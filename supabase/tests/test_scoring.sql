-- supabase/tests/test_scoring.sql
-- Scoring vectors against src/game/rules.ts. Every assertion raises on mismatch
-- and psql runs with ON_ERROR_STOP=1.
--
-- Run as the PostgreSQL superuser: RLS is not the subject here, the trusted
-- scoring formulas are.

create temp table ctx (
  k text primary key,
  sid uuid,
  payload jsonb
);

-- Fake auth users; handle_new_user() provisions the profiles.
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'best@test.id',
   '{"username":"best_player","display_name":"Best Player"}'),
  ('11111111-1111-1111-1111-111111111112', 'trash@test.id',
   '{"username":"trash_player","display_name":"Trash Player"}'),
  ('11111111-1111-1111-1111-111111111113', 'trash0@test.id',
   '{"username":"trash_zero","display_name":"Trash Zero"}'),
  ('11111111-1111-1111-1111-111111111114', 'worst@test.id',
   '{"username":"worst_player","display_name":"Worst Player"}'),
  ('11111111-1111-1111-1111-111111111115', 'grades@test.id',
   '{"username":"grade_player","display_name":"Grade Player"}'),
  ('11111111-1111-1111-1111-111111111116', 'bounds@test.id',
   '{"username":"bounds_player","display_name":"Bounds Player"}');

-- ---------------------------------------------------------------------------
-- Best path: every action, every spot, best choices -> 100 / 100 / 100 / S
-- ---------------------------------------------------------------------------
do $$
declare
  v_user uuid := '11111111-1111-1111-1111-111111111111';
  v_sid uuid;
  v_ans jsonb;
  v_res jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text, false);

  v_sid := (public.start_game_session(null) ->> 'session_id')::uuid;

  v_ans := public.submit_answer(v_sid, 'q_ch1', 'A');
  if (v_ans ->> 'score_delta')::int <> 10
     or (v_ans ->> 'cleanliness_penalty')::int <> 0
     or (v_ans ->> 'answer_order')::int <> 1 then
    raise exception 'ASSERT FAILED best: unexpected submit_answer payload %', v_ans;
  end if;

  perform public.submit_answer(v_sid, 'q_ch2', 'A');
  perform public.submit_answer(v_sid, 'q_ch3', 'A');

  v_res := public.complete_game_session(
    v_sid,
    '{"action_points":388,"disposed_trash":26,"completed_wipes":3,
      "completed_tidies":8,"completed_returns":4,"completed_spots":6}'::jsonb
  );

  if (v_res ->> 'responsibility_score')::int <> 100 then
    raise exception 'ASSERT FAILED best responsibility: % (expected 100)', v_res;
  end if;
  if (v_res ->> 'cleanliness_score')::int <> 100 then
    raise exception 'ASSERT FAILED best cleanliness: % (expected 100)', v_res;
  end if;
  if (v_res ->> 'total_score')::int <> 100 then
    raise exception 'ASSERT FAILED best total: % (expected 100)', v_res;
  end if;
  if (v_res ->> 'final_grade') <> 'S' then
    raise exception 'ASSERT FAILED best grade: % (expected S)', v_res;
  end if;
  if (v_res ->> 'completed_spots')::int <> 6 then
    raise exception 'ASSERT FAILED best spots: %', v_res;
  end if;
  -- eco_hero + responsible_student + perfect_day + good_samaritan
  if jsonb_array_length(v_res -> 'achievements') <> 4 then
    raise exception 'ASSERT FAILED best achievements: % (expected 4)', v_res;
  end if;

  insert into ctx values ('best', v_sid, v_res);
end
$$;

-- ---------------------------------------------------------------------------
-- Trash-only with all-B choices.
-- storyData.ts: ch1 B +5, ch2 B +3, ch3 B -10 (and ch3 B carries penalty 8).
--   responsibility = round(30 + 203/388*40 - 2) = round(48.9278) = 49
--   cleanliness    = 30 + 32 - 8                 = 54
-- NOTE: the task brief expected 62 here, but rules.ts always subtracts the
-- DB-derived penalty and q_ch3_B has cleanlinessPenalty 8. The penalty-free
-- trash-only case (below) is exactly 62, matching the intended cap.
-- ---------------------------------------------------------------------------
do $$
declare
  v_user uuid := '11111111-1111-1111-1111-111111111112';
  v_sid uuid;
  v_res jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text, false);

  v_sid := (public.start_game_session(null) ->> 'session_id')::uuid;
  perform public.submit_answer(v_sid, 'q_ch1', 'B');
  perform public.submit_answer(v_sid, 'q_ch2', 'B');
  perform public.submit_answer(v_sid, 'q_ch3', 'B');

  v_res := public.complete_game_session(
    v_sid,
    '{"action_points":203,"disposed_trash":26,"completed_wipes":0,
      "completed_tidies":0,"completed_returns":0,"completed_spots":0}'::jsonb
  );

  if (v_res ->> 'responsibility_score')::int <> 49 then
    raise exception 'ASSERT FAILED trash-only responsibility: % (expected 49)', v_res;
  end if;
  if (v_res ->> 'cleanliness_score')::int <> 54 then
    raise exception 'ASSERT FAILED trash-only cleanliness: % (expected 54 = 62 - 8)', v_res;
  end if;
  if (v_res ->> 'total_score')::int <> 52 then
    raise exception 'ASSERT FAILED trash-only total: % (expected 52)', v_res;
  end if;
  if (v_res ->> 'final_grade') <> 'D' then
    raise exception 'ASSERT FAILED trash-only grade: % (expected D)', v_res;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Trash-only with no recorded answers: the 62 cleanliness cap from rules.ts.
-- ---------------------------------------------------------------------------
do $$
declare
  v_user uuid := '11111111-1111-1111-1111-111111111113';
  v_sid uuid;
  v_res jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text, false);

  v_sid := (public.start_game_session(null) ->> 'session_id')::uuid;

  v_res := public.complete_game_session(
    v_sid,
    '{"action_points":203,"disposed_trash":26,"completed_wipes":0,
      "completed_tidies":0,"completed_returns":0,"completed_spots":0}'::jsonb
  );

  if (v_res ->> 'cleanliness_score')::int <> 62 then
    raise exception 'ASSERT FAILED trash-only(no answers) cleanliness: % (expected 62)', v_res;
  end if;
  if (v_res ->> 'responsibility_score')::int <> 51 then
    raise exception 'ASSERT FAILED trash-only(no answers) responsibility: % (expected 51)', v_res;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Worst path: C + C + C, all actions, all counts.
--   responsibility = 30 + 40 - 40 = 30
--   cleanliness    = 100 - (8 + 8 + 12) = 72
-- ---------------------------------------------------------------------------
do $$
declare
  v_user uuid := '11111111-1111-1111-1111-111111111114';
  v_sid uuid;
  v_res jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text, false);

  v_sid := (public.start_game_session(null) ->> 'session_id')::uuid;
  perform public.submit_answer(v_sid, 'q_ch1', 'C');
  perform public.submit_answer(v_sid, 'q_ch2', 'C');
  perform public.submit_answer(v_sid, 'q_ch3', 'C');

  v_res := public.complete_game_session(
    v_sid,
    '{"action_points":388,"disposed_trash":26,"completed_wipes":3,
      "completed_tidies":8,"completed_returns":4,"completed_spots":6}'::jsonb
  );

  if (v_res ->> 'responsibility_score')::int <> 30 then
    raise exception 'ASSERT FAILED worst responsibility: % (expected 30)', v_res;
  end if;
  if (v_res ->> 'cleanliness_score')::int <> 72 then
    raise exception 'ASSERT FAILED worst cleanliness: % (expected 72)', v_res;
  end if;
  if (v_res ->> 'final_grade') <> 'D' then
    raise exception 'ASSERT FAILED worst grade: % (expected D)', v_res;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Grade boundaries via the score helper (action_points = 388 -> base 70).
-- delta: +20 -> 90 S | +19 -> 89 A | +10 -> 80 A | +9 -> 79 B
--        -5  -> 65 B | -6  -> 64 C | -20 -> 50 C | -21 -> 49 D
-- ---------------------------------------------------------------------------
do $$
declare
  v_user uuid := '11111111-1111-1111-1111-111111111115';
  v_deltas int[] := array[20, 19, 10, 9, -5, -6, -20, -21];
  v_resp int[] := array[90, 89, 80, 79, 65, 64, 50, 49];
  v_grades text[] := array['S', 'A', 'A', 'B', 'B', 'C', 'C', 'D'];
  v_sid uuid;
  v_scores record;
  i int;
begin
  for i in 1 .. array_length(v_deltas, 1) loop
    insert into public.game_sessions (user_id) values (v_user) returning id into v_sid;

    insert into public.user_answers
      (session_id, question_id, selected_option, score_awarded, answer_order)
    values
      (v_sid, 'q_ch1', 'q_ch1_A', v_deltas[i], 1);

    select * into v_scores
      from public.calculate_final_scores(
        v_sid,
        '{"action_points":388,"disposed_trash":0,"completed_wipes":0,
          "completed_tidies":0,"completed_returns":0,"completed_spots":0}'::jsonb
      );

    if v_scores.responsibility_score <> v_resp[i] then
      raise exception 'ASSERT FAILED boundary %: responsibility % (expected %)',
        i, v_scores.responsibility_score, v_resp[i];
    end if;
    if v_scores.final_grade <> v_grades[i] then
      raise exception 'ASSERT FAILED boundary %: grade % (expected % for resp %)',
        i, v_scores.final_grade, v_grades[i], v_resp[i];
    end if;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Idempotency: second complete returns the stored result, no duplicate row,
-- completed_at unchanged, no re-awarded achievements.
-- ---------------------------------------------------------------------------
do $$
declare
  v_sid uuid;
  v_before timestamptz;
  v_after timestamptz;
  v_first jsonb;
  v_second jsonb;
  v_count int;
begin
  select sid, payload into v_sid, v_first from ctx where k = 'best';
  perform set_config('request.jwt.claims',
    '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
  select completed_at into v_before from public.game_sessions where id = v_sid;

  v_second := public.complete_game_session(
    v_sid,
    '{"action_points":388,"disposed_trash":26,"completed_wipes":3,
      "completed_tidies":8,"completed_returns":4,"completed_spots":6}'::jsonb
  );

  select completed_at into v_after from public.game_sessions where id = v_sid;

  if v_after <> v_before then
    raise exception 'ASSERT FAILED idempotency: completed_at changed (% -> %)', v_before, v_after;
  end if;
  if (v_second ->> 'total_score')::int <> (v_first ->> 'total_score')::int
     or (v_second ->> 'responsibility_score')::int <> (v_first ->> 'responsibility_score')::int
     or (v_second ->> 'cleanliness_score')::int <> (v_first ->> 'cleanliness_score')::int
     or (v_second ->> 'final_grade') <> (v_first ->> 'final_grade') then
    raise exception 'ASSERT FAILED idempotency: payload changed % vs %', v_second, v_first;
  end if;
  if jsonb_array_length(v_second -> 'achievements') <> 0 then
    raise exception 'ASSERT FAILED idempotency: achievements re-awarded %', v_second;
  end if;

  select count(*) into v_count from public.game_results where session_id = v_sid;
  if v_count <> 1 then
    raise exception 'ASSERT FAILED idempotency: % game_results rows (expected 1)', v_count;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Bounds: out-of-range stats are rejected, session stays active, no result.
-- ---------------------------------------------------------------------------
do $$
declare
  v_user uuid := '11111111-1111-1111-1111-111111111116';
  v_sid uuid;
  v_caught boolean;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_user, 'role', 'authenticated')::text, false);
  v_sid := (public.start_game_session(null) ->> 'session_id')::uuid;

  v_caught := false;
  begin
    perform public.complete_game_session(
      v_sid,
      '{"action_points":389,"disposed_trash":26,"completed_wipes":3,
        "completed_tidies":8,"completed_returns":4,"completed_spots":6}'::jsonb
    );
  exception when others then
    v_caught := true;
    if sqlerrm <> 'invalid_stats' then
      raise exception 'ASSERT FAILED bounds: expected invalid_stats, got %', sqlerrm;
    end if;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED bounds: action_points=389 accepted';
  end if;

  v_caught := false;
  begin
    perform public.complete_game_session(
      v_sid,
      '{"action_points":388,"disposed_trash":27,"completed_wipes":3,
        "completed_tidies":8,"completed_returns":4,"completed_spots":6}'::jsonb
    );
  exception when others then
    v_caught := true;
    if sqlerrm <> 'invalid_stats' then
      raise exception 'ASSERT FAILED bounds: expected invalid_stats, got %', sqlerrm;
    end if;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED bounds: disposed_trash=27 accepted';
  end if;

  if (select status from public.game_sessions where id = v_sid) <> 'in_progress' then
    raise exception 'ASSERT FAILED bounds: session no longer in_progress';
  end if;
  if exists (select 1 from public.game_results where session_id = v_sid) then
    raise exception 'ASSERT FAILED bounds: result row created despite invalid stats';
  end if;
end
$$;
