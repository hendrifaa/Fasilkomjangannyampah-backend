-- supabase/tests/test_privacy.sql
-- Public answers / reflections / survey privacy behaviour, using fresh users
-- so the suite does not depend on rows created by test_rls.sql.

-- ---------------------------------------------------------------------------
-- Fixtures: privacy_owner (P) and privacy_viewer (Q)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('91000000-0000-0000-0000-000000000001', 'privacy_owner@test.id',
   '{"username":"privacy_owner","display_name":"Privacy Owner"}'),
  ('92000000-0000-0000-0000-000000000002', 'privacy_viewer@test.id',
   '{"username":"privacy_viewer","display_name":"Privacy Viewer"}');

-- ---------------------------------------------------------------------------
-- P plays one full session (pre survey + answer + private reflection),
-- completes it, then adds a post survey and a public reflection.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"91000000-0000-0000-0000-000000000001","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  v_sid uuid;
  v_res jsonb;
begin
  v_sid := (public.start_game_session('kadang') ->> 'session_id')::uuid;
  perform set_config('tyb.p_done', v_sid::text, false);

  perform public.submit_answer(v_sid, 'q_ch1', 'A');

  insert into public.user_reflections
    (session_id, user_id, reflection_question, reflection_answer, is_public)
  values
    (v_sid, auth.uid(), 'whyUserResponsibility', 'Karena kampus ruang bersama.', false);

  v_res := public.complete_game_session(
    v_sid,
    '{"action_points":100,"disposed_trash":10,"completed_wipes":1,
      "completed_tidies":2,"completed_returns":1,"completed_spots":2}'::jsonb
  );
  if (v_res ->> 'session_id')::uuid <> v_sid then
    raise exception 'ASSERT FAILED: setup completion returned %', v_res;
  end if;

  insert into public.user_surveys (user_id, session_id, phase, answer)
  values (auth.uid(), v_sid, 'post', 'ya_selalu');

  insert into public.user_reflections
    (session_id, user_id, reflection_question, reflection_answer, is_public)
  values
    (v_sid, auth.uid(), 'feelingOthersTrash', 'Kasihan melihat sampah orang lain.', true);
end
$$;

reset role;

-- ---------------------------------------------------------------------------
-- Q: share_answers is still false -> no answers. Reflections: public only.
-- Surveys are private. survey_comparison is hidden.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"92000000-0000-0000-0000-000000000002","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  v_sid uuid := current_setting('tyb.p_done')::uuid;
  v_owner uuid := '91000000-0000-0000-0000-000000000001';
  v_rows int;
  v_stats jsonb;
begin
  select count(*) into v_rows from public.get_public_session_answers(v_sid);
  if v_rows <> 0 then
    raise exception 'ASSERT FAILED: viewer saw answers while share_answers=false (% rows)', v_rows;
  end if;

  select count(*) into v_rows from public.get_public_reflections(v_sid);
  if v_rows <> 1 then
    raise exception 'ASSERT FAILED: viewer should see exactly 1 public reflection, got %', v_rows;
  end if;
  if exists (select 1 from public.get_public_reflections(v_sid) where not is_public) then
    raise exception 'ASSERT FAILED: viewer saw a private reflection';
  end if;

  if (select count(*) from public.user_surveys where user_id = v_owner) <> 0 then
    raise exception 'ASSERT FAILED: viewer can read owner surveys';
  end if;

  v_stats := public.get_player_stats(v_owner);
  if v_stats -> 'survey_comparison' <> 'null'::jsonb then
    raise exception 'ASSERT FAILED: survey_comparison leaked to viewer: %', v_stats;
  end if;
end
$$;

reset role;

-- ---------------------------------------------------------------------------
-- P opts in and starts an in-progress session with an answer and a public
-- reflection. In-progress data stays private even when share_answers is true.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"91000000-0000-0000-0000-000000000001","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  v_sid uuid;
begin
  update public.profiles set share_answers = true where id = auth.uid();
  if not (select share_answers from public.profiles where id = auth.uid()) then
    raise exception 'ASSERT FAILED: owner could not update share_answers';
  end if;

  v_sid := (public.start_game_session(null) ->> 'session_id')::uuid;
  perform set_config('tyb.p_active', v_sid::text, false);
  perform public.submit_answer(v_sid, 'q_ch1', 'A');

  insert into public.user_reflections
    (session_id, user_id, reflection_question, reflection_answer, is_public)
  values
    (v_sid, auth.uid(), 'habitToChange', 'Refleksi sesi yang belum selesai.', true);
end
$$;

reset role;

-- ---------------------------------------------------------------------------
-- Q: completed + opted-in -> answers visible; in-progress -> nothing.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"92000000-0000-0000-0000-000000000002","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  v_done uuid := current_setting('tyb.p_done')::uuid;
  v_active uuid := current_setting('tyb.p_active')::uuid;
  v_rows int;
begin
  select count(*) into v_rows from public.get_public_session_answers(v_done);
  if v_rows <> 1 then
    raise exception 'ASSERT FAILED: viewer should see 1 answer after opt-in, got %', v_rows;
  end if;

  select count(*) into v_rows from public.get_public_session_answers(v_active);
  if v_rows <> 0 then
    raise exception 'ASSERT FAILED: viewer saw answers of an in-progress session (% rows)', v_rows;
  end if;

  select count(*) into v_rows from public.get_public_reflections(v_active);
  if v_rows <> 0 then
    raise exception 'ASSERT FAILED: viewer saw reflections of an in-progress session (% rows)', v_rows;
  end if;
end
$$;

reset role;

-- ---------------------------------------------------------------------------
-- P (owner): sees everything, including private rows and in-progress data;
-- receives the survey comparison.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"91000000-0000-0000-0000-000000000001","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  v_done uuid := current_setting('tyb.p_done')::uuid;
  v_active uuid := current_setting('tyb.p_active')::uuid;
  v_rows int;
  v_stats jsonb;
  v_survey jsonb;
begin
  select count(*) into v_rows from public.get_public_reflections(v_done);
  if v_rows <> 2 then
    raise exception 'ASSERT FAILED: owner should see 2 reflections, got %', v_rows;
  end if;

  select count(*) into v_rows from public.get_public_session_answers(v_active);
  if v_rows <> 1 then
    raise exception 'ASSERT FAILED: owner should see own in-progress answer, got %', v_rows;
  end if;

  select count(*) into v_rows from public.user_surveys where user_id = auth.uid();
  if v_rows <> 2 then
    raise exception 'ASSERT FAILED: owner should see 2 surveys, got %', v_rows;
  end if;

  v_stats := public.get_player_stats(auth.uid());
  v_survey := v_stats -> 'survey_comparison';
  if v_survey = 'null'::jsonb then
    raise exception 'ASSERT FAILED: owner survey_comparison missing: %', v_stats;
  end if;
  if (v_survey ->> 'pre_average')::numeric <> 1
     or (v_survey ->> 'post_average')::numeric <> 2
     or (v_survey ->> 'delta')::numeric <> 1
     or (v_survey ->> 'pre_count')::int <> 1
     or (v_survey ->> 'post_count')::int <> 1 then
    raise exception 'ASSERT FAILED: survey_comparison mismatch: %', v_survey;
  end if;
end
$$;

reset role;
select set_config('request.jwt.claims', '', false);
