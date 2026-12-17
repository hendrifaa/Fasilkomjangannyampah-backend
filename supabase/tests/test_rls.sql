-- supabase/tests/test_rls.sql
-- Exercises RPC ownership checks, RLS visibility, table privileges,
-- leaderboard windows/tie-breaks, admin analytics and profile provisioning.
--
-- Callers are simulated the Supabase way:
--   SET request.jwt.claims = '{"sub":"<uuid>","role":"authenticated"}';
--   SET ROLE authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'alice@test.id',
   '{"username":"alice","display_name":"Alice"}'),
  ('b0000000-0000-0000-0000-000000000002', 'bob@test.id',
   '{"username":"bob","display_name":"Bob"}'),
  ('c0000000-0000-0000-0000-000000000003', 'week@test.id',
   '{"username":"week_player","display_name":"Week Player"}'),
  ('d0000000-0000-0000-0000-000000000004', 'old@test.id',
   '{"username":"old_player","display_name":"Old Player"}'),
  ('e0000000-0000-0000-0000-000000000005', 'bravo@test.id',
   '{"username":"tie_bravo","display_name":"Tie Bravo"}'),
  ('e0000000-0000-0000-0000-000000000006', 'alpha@test.id',
   '{"username":"tie_alpha","display_name":"Tie Alpha"}'),
  ('e0000000-0000-0000-0000-000000000007', 'charlie@test.id',
   '{"username":"tie_charlie","display_name":"Tie Charlie"}'),
  ('f0000000-0000-0000-0000-000000000008', 'early1@test.id',
   '{"username":"early_one","display_name":"Early One"}'),
  ('f0000000-0000-0000-0000-000000000009', 'early2@test.id',
   '{"username":"early_two","display_name":"Early Two"}');

-- ---------------------------------------------------------------------------
-- User A plays: starts (pre survey), answers once, writes a reflection.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  v_sid uuid;
  v_ans jsonb;
begin
  v_sid := (public.start_game_session('kadang') ->> 'session_id')::uuid;
  perform set_config('tyb.a_sid', v_sid::text, false);

  v_ans := public.submit_answer(v_sid, 'q_ch1', 'A');
  if (v_ans ->> 'answer_order')::int <> 1 then
    raise exception 'ASSERT FAILED: first answer_order should be 1, got %', v_ans;
  end if;

  insert into public.user_reflections
    (session_id, user_id, reflection_question, reflection_answer, is_public)
  values
    (v_sid, auth.uid(), 'habitToChange', 'Selalu membuang sampah pada tempatnya.', false);
end
$$;

-- A sees their own rows.
do $$
declare
  v_sid uuid := current_setting('tyb.a_sid')::uuid;
begin
  if (select count(*) from public.game_sessions where id = v_sid) <> 1 then
    raise exception 'ASSERT FAILED: A cannot see own session';
  end if;
  if (select count(*) from public.user_answers where session_id = v_sid) <> 1 then
    raise exception 'ASSERT FAILED: A cannot see own answers';
  end if;
  if (select count(*) from public.user_surveys where session_id = v_sid) <> 1 then
    raise exception 'ASSERT FAILED: A cannot see own survey';
  end if;
  if (select count(*) from public.user_reflections where session_id = v_sid) <> 1 then
    raise exception 'ASSERT FAILED: A cannot see own reflection';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- User B: cannot see A's private rows, CAN see profiles, cannot play A's game.
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims',
  '{"sub":"b0000000-0000-0000-0000-000000000002","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  v_sid uuid := current_setting('tyb.a_sid')::uuid;
  v_caught boolean := false;
begin
  if (select count(*) from public.game_sessions where id = v_sid) <> 0 then
    raise exception 'ASSERT FAILED: B can read A sessions';
  end if;
  if (select count(*) from public.user_answers where session_id = v_sid) <> 0 then
    raise exception 'ASSERT FAILED: B can read A answers';
  end if;
  if (select count(*) from public.user_surveys where session_id = v_sid) <> 0 then
    raise exception 'ASSERT FAILED: B can read A surveys';
  end if;
  if (select count(*) from public.user_reflections where session_id = v_sid) <> 0 then
    raise exception 'ASSERT FAILED: B can read A reflections';
  end if;

  if (select count(*) from public.profiles
       where id = 'a0000000-0000-0000-0000-000000000001') <> 1 then
    raise exception 'ASSERT FAILED: B cannot read public profiles';
  end if;

  begin
    perform public.submit_answer(v_sid, 'q_ch2', 'A');
  exception when others then
    v_caught := true;
    if sqlerrm <> 'session_not_found' then
      raise exception 'ASSERT FAILED: expected session_not_found, got %', sqlerrm;
    end if;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED: B submitted an answer to A session';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Duplicate answer by A -> already_answered
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  v_sid uuid := current_setting('tyb.a_sid')::uuid;
  v_caught boolean := false;
begin
  begin
    perform public.submit_answer(v_sid, 'q_ch1', 'B');
  exception when others then
    v_caught := true;
    if sqlerrm <> 'already_answered' then
      raise exception 'ASSERT FAILED: expected already_answered, got %', sqlerrm;
    end if;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED: duplicate answer accepted';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- A completes the session.
-- ---------------------------------------------------------------------------
do $$
declare
  v_sid uuid := current_setting('tyb.a_sid')::uuid;
  v_res jsonb;
begin
  v_res := public.complete_game_session(
    v_sid,
    '{"action_points":203,"disposed_trash":26,"completed_wipes":0,
      "completed_tidies":0,"completed_returns":0,"completed_spots":0}'::jsonb
  );
  if (v_res ->> 'session_id')::uuid <> v_sid then
    raise exception 'ASSERT FAILED: complete returned wrong session %', v_res;
  end if;
  perform set_config('tyb.a_res', v_res::text, false);
end
$$;

-- ---------------------------------------------------------------------------
-- B can read A's game_results (public) but cannot mutate them; B cannot
-- complete A's session either.
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims',
  '{"sub":"b0000000-0000-0000-0000-000000000002","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  v_a uuid := 'a0000000-0000-0000-0000-000000000001';
  v_sid uuid := current_setting('tyb.a_sid')::uuid;
  v_caught boolean;
begin
  if (select count(*) from public.game_results where user_id = v_a) <> 1 then
    raise exception 'ASSERT FAILED: B cannot read public game_results';
  end if;

  v_caught := false;
  begin
    update public.game_results set total_score = 100 where user_id = v_a;
  exception when insufficient_privilege then
    v_caught := true;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED: B updated game_results';
  end if;

  v_caught := false;
  begin
    perform public.complete_game_session(
      v_sid,
      '{"action_points":0,"disposed_trash":0,"completed_wipes":0,
        "completed_tidies":0,"completed_returns":0,"completed_spots":0}'::jsonb
    );
  exception when others then
    v_caught := true;
    if sqlerrm <> 'session_not_found' then
      raise exception 'ASSERT FAILED: expected session_not_found, got %', sqlerrm;
    end if;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED: B completed A session';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- A: no direct writes to sessions/results; no self-promotion.
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  v_caught boolean;
begin
  v_caught := false;
  begin
    insert into public.game_sessions (user_id) values (auth.uid());
  exception when insufficient_privilege then
    v_caught := true;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED: A inserted a game_session directly';
  end if;

  v_caught := false;
  begin
    update public.game_results set total_score = 100
     where user_id = auth.uid();
  exception when insufficient_privilege then
    v_caught := true;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED: A updated game_results directly';
  end if;

  v_caught := false;
  begin
    update public.profiles set role = 'admin' where id = auth.uid();
  exception when insufficient_privilege then
    v_caught := true;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED: A promoted themselves to admin';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Leaderboard fixtures (completed sessions with controlled timestamps).
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '', false);

insert into public.game_sessions
  (id, user_id, started_at, completed_at, status,
   total_score, final_grade, responsibility_score, cleanliness_score, completed_spots)
values
  ('10000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000003',
   now() - interval '2 hours', now() - interval '1 hour', 'completed', 90, 'S', 90, 90, 6),
  ('10000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000003',
   now() - interval '10 days', now() - interval '9 days', 'completed', 50, 'D', 50, 50, 1),
  ('10000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000004',
   now() - interval '10 days', now() - interval '9 days', 'completed', 95, 'S', 95, 95, 6),
  ('10000000-0000-0000-0000-000000000004', 'd0000000-0000-0000-0000-000000000004',
   now() - interval '20 days', now() - interval '19 days', 'completed', 60, 'C', 60, 60, 2),
  ('10000000-0000-0000-0000-000000000005', 'e0000000-0000-0000-0000-000000000005',
   now() - interval '3 hours', now() - interval '2 hours', 'completed', 80, 'A', 80, 80, 4),
  ('10000000-0000-0000-0000-000000000006', 'e0000000-0000-0000-0000-000000000006',
   now() - interval '3 hours', now() - interval '2 hours', 'completed', 80, 'A', 80, 80, 4),
  ('10000000-0000-0000-0000-000000000007', 'e0000000-0000-0000-0000-000000000007',
   now() - interval '3 hours', now() - interval '2 hours', 'completed', 80, 'A', 80, 80, 4),
  ('10000000-0000-0000-0000-000000000008', 'f0000000-0000-0000-0000-000000000008',
   now() - interval '4 hours', now() - interval '3 hours', 'completed', 70, 'B', 70, 70, 3),
  ('10000000-0000-0000-0000-000000000009', 'f0000000-0000-0000-0000-000000000009',
   now() - interval '4 hours', now() - interval '3 hours', 'completed', 70, 'B', 70, 70, 3);

insert into public.game_results
  (session_id, user_id, total_score, responsibility_score, cleanliness_score,
   completed_spots, final_grade, created_at)
values
  ('10000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000003', 90, 90, 90, 6, 'S', now() - interval '1 hour'),
  ('10000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000003', 50, 50, 50, 1, 'D', now() - interval '9 days'),
  ('10000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000004', 95, 95, 95, 6, 'S', now() - interval '9 days'),
  ('10000000-0000-0000-0000-000000000004', 'd0000000-0000-0000-0000-000000000004', 60, 60, 60, 2, 'C', now() - interval '19 days'),
  ('10000000-0000-0000-0000-000000000005', 'e0000000-0000-0000-0000-000000000005', 80, 80, 80, 4, 'A', '2026-06-01 00:00:00+00'),
  ('10000000-0000-0000-0000-000000000006', 'e0000000-0000-0000-0000-000000000006', 80, 80, 80, 4, 'A', '2026-06-01 00:00:00+00'),
  ('10000000-0000-0000-0000-000000000007', 'e0000000-0000-0000-0000-000000000007', 80, 80, 80, 4, 'A', '2026-06-01 00:00:00+00'),
  ('10000000-0000-0000-0000-000000000008', 'f0000000-0000-0000-0000-000000000008', 70, 70, 70, 3, 'B', '2026-06-02 00:00:00+00'),
  ('10000000-0000-0000-0000-000000000009', 'f0000000-0000-0000-0000-000000000009', 70, 70, 70, 3, 'B', '2026-06-03 00:00:00+00');

do $$
declare
  v_week uuid[];
  v_best int;
  v_games int;
begin
  -- Same score, same achieved_at -> username ASC.
  select array_agg(user_id order by rank) into v_week
    from public.get_leaderboard('week')
   where user_id in (
     'e0000000-0000-0000-0000-000000000005',
     'e0000000-0000-0000-0000-000000000006',
     'e0000000-0000-0000-0000-000000000007'
   );
  if v_week <> array[
       'e0000000-0000-0000-0000-000000000006',
       'e0000000-0000-0000-0000-000000000005',
       'e0000000-0000-0000-0000-000000000007'
     ]::uuid[] then
    raise exception 'ASSERT FAILED: three-way tie should order by username ASC, got %', v_week;
  end if;

  -- Same score, earlier achieved_at ranks first.
  if (select rank from public.get_leaderboard('week')
       where user_id = 'f0000000-0000-0000-0000-000000000008')
     >
     (select rank from public.get_leaderboard('week')
       where user_id = 'f0000000-0000-0000-0000-000000000009') then
    raise exception 'ASSERT FAILED: earlier achieved_at should rank first';
  end if;

  -- 9-day-old completion is outside 'week' but inside 'all'.
  if exists (select 1 from public.get_leaderboard('week')
              where user_id = 'd0000000-0000-0000-0000-000000000004') then
    raise exception 'ASSERT FAILED: 9-day-old session leaked into week leaderboard';
  end if;
  if (select rank from public.get_leaderboard('all')
       where user_id = 'd0000000-0000-0000-0000-000000000004')
     >=
     (select rank from public.get_leaderboard('all')
       where user_id = 'c0000000-0000-0000-0000-000000000003') then
    raise exception 'ASSERT FAILED: 95-point player should outrank 90-point player in all-time';
  end if;

  -- completed_games is all-time, best_score is windowed.
  select best_score, completed_games into v_best, v_games
    from public.get_leaderboard('week')
   where user_id = 'c0000000-0000-0000-0000-000000000003';
  if v_best <> 90 or v_games <> 2 then
    raise exception 'ASSERT FAILED: week row expected best 90 / games 2, got % / %', v_best, v_games;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- anon: can call the leaderboard, cannot read game_sessions.
-- ---------------------------------------------------------------------------
set role anon;

do $$
declare
  v_rows int;
begin
  select count(*) into v_rows from public.get_leaderboard('all');
  if v_rows < 1 then
    raise exception 'ASSERT FAILED: anon leaderboard returned no rows';
  end if;
end
$$;

do $$
declare
  v_caught boolean := false;
begin
  begin
    perform 1 from public.game_sessions limit 1;
  exception when insufficient_privilege then
    v_caught := true;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED: anon can read game_sessions';
  end if;
end
$$;

reset role;

-- invalid period
do $$
declare
  v_caught boolean := false;
begin
  begin
    perform public.get_leaderboard('month');
  exception when others then
    v_caught := true;
    if sqlerrm <> 'invalid_period' then
      raise exception 'ASSERT FAILED: expected invalid_period, got %', sqlerrm;
    end if;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED: invalid period accepted';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Admin analytics: non-admin raises; admin gets consistent data.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"b0000000-0000-0000-0000-000000000002","role":"authenticated"}', false);

do $$
declare
  v_caught boolean := false;
begin
  begin
    perform public.get_admin_analytics();
  exception when others then
    v_caught := true;
    if sqlerrm <> 'not_admin' then
      raise exception 'ASSERT FAILED: expected not_admin, got %', sqlerrm;
    end if;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED: non-admin accessed analytics';
  end if;
end
$$;

update public.profiles
   set role = 'admin'
 where id = 'a0000000-0000-0000-0000-000000000001';

select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}', false);

do $$
declare
  v jsonb;
  v_bad int;
begin
  v := public.get_admin_analytics();

  if not (v ? 'total_players' and v ? 'total_sessions' and v ? 'completed_sessions'
          and v ? 'abandoned_sessions' and v ? 'in_progress_sessions'
          and v ? 'average_score' and v ? 'average_responsibility'
          and v ? 'average_cleanliness' and v ? 'top_answers') then
    raise exception 'ASSERT FAILED: analytics missing keys: %', v;
  end if;

  if (v ->> 'total_players')::int <> (select count(*) from public.profiles)
     or (v ->> 'total_sessions')::int <> (select count(*) from public.game_sessions)
     or (v ->> 'completed_sessions')::int
        <> (select count(*) from public.game_sessions where status = 'completed')
     or (v ->> 'abandoned_sessions')::int
        <> (select count(*) from public.game_sessions where status = 'abandoned')
     or (v ->> 'in_progress_sessions')::int
        <> (select count(*) from public.game_sessions where status = 'in_progress') then
    raise exception 'ASSERT FAILED: analytics session counts mismatch: %', v;
  end if;

  -- Every top_answers pick_count must match user_answers, and each question's
  -- pick_percent must be count / total picks rounded to one decimal.
  select count(*) into v_bad
    from (
      select e,
             (e ->> 'pick_count')::int as pick_count,
             (e ->> 'pick_percent')::numeric as pick_percent,
             sum((e ->> 'pick_count')::int)
               over (partition by e ->> 'question_id') as question_picks
        from jsonb_array_elements(v -> 'top_answers') e
    ) x
   where x.pick_count <> (
           select count(*)
             from public.user_answers a
             join public.answer_options o on o.id = a.selected_option
            where a.question_id = x.e ->> 'question_id'
              and o.label = x.e ->> 'option_label'
         )
      or x.pick_percent <> round(
           100.0 * x.pick_count / x.question_picks,
           1
         );

  if v_bad > 0 then
    raise exception 'ASSERT FAILED: % top_answers rows inconsistent', v_bad;
  end if;
end
$$;

-- The authenticated role can execute it too (grant check).
set role authenticated;
do $$
begin
  if public.get_admin_analytics() is null then
    raise exception 'ASSERT FAILED: analytics returned null';
  end if;
end
$$;
reset role;

-- Back to a normal player for the profile tests.
update public.profiles
   set role = 'user'
 where id = 'a0000000-0000-0000-0000-000000000001';

-- ---------------------------------------------------------------------------
-- handle_new_user: sanitising and fallbacks
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  (gen_random_uuid(), 'budi@test.id', '{"username":"Budi_123","display_name":"Budi"}'),
  (gen_random_uuid(), 'Siti@test.id', '{}');

do $$
begin
  if not exists (select 1 from public.profiles
                  where username = 'budi_123' and display_name = 'Budi') then
    raise exception 'ASSERT FAILED: handle_new_user did not sanitise Budi_123';
  end if;
  if not exists (select 1 from public.profiles
                  where username = 'siti' and display_name = 'siti') then
    raise exception 'ASSERT FAILED: handle_new_user email fallback failed';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Own-profile updates: username/display_name allowed, role not.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  v_caught boolean;
begin
  update public.profiles
     set username = 'hacked', display_name = 'Hacked Name'
   where id = auth.uid();

  if not exists (select 1 from public.profiles
                  where id = auth.uid()
                    and username = 'hacked'
                    and display_name = 'Hacked Name') then
    raise exception 'ASSERT FAILED: own username/display_name update was not applied';
  end if;

  v_caught := false;
  begin
    update public.profiles set role = 'admin' where id = auth.uid();
  exception when insufficient_privilege then
    v_caught := true;
  end;
  if not v_caught then
    raise exception 'ASSERT FAILED: A promoted themselves to admin';
  end if;
end
$$;

reset role;
