-- 20261217090300_game_session_rpcs.sql
-- Trusted scoring + session lifecycle RPCs.
--
-- Scoring mirrors src/game/rules.ts EXACTLY:
--   clampScore(x)          = max(0, min(100, Math.round(x)))
--   responsibility         = clampScore(30 + min(1, action_points/388)*40 + sum(choice deltas))
--   cleanliness            = clampScore(30 + trash/26*32 + wipes/3*7 + tidies/8*8
--                                       + returns/4*8 + spots/6*15 - penalty)
--   total_score            = round((responsibility + cleanliness) / 2)   -- backend composite
--   final_grade            = computeGrade(responsibility): >=90 S, >=80 A, >=65 B, >=50 C, else D
--
-- Choice deltas and cleanliness penalties are NEVER trusted from the client:
-- they are derived from the answers recorded in user_answers / answer_options.

create function public.calculate_final_scores(p_session_id uuid, p_stats jsonb)
returns table (
  responsibility_score int,
  cleanliness_score int,
  total_score int,
  completed_spots int,
  final_grade text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  -- Canonical world totals (src/game/worldData.ts):
  -- 26 trash items, 3 wipe tasks, 8 tidy tasks, 4 return items, 6 spots.
  c_total_trash constant int := 26;
  c_total_wipes constant int := 3;
  c_total_tidies constant int := 8;
  c_total_returns constant int := 4;
  c_total_spots constant int := 6;
  -- Maximum raw action points (src/game/rules.ts MAX_ACTION_POINTS).
  c_max_action_points constant int := 388;

  v_action_points numeric;
  v_disposed_trash numeric;
  v_completed_wipes numeric;
  v_completed_tidies numeric;
  v_completed_returns numeric;
  v_completed_spots numeric;
  v_choice_delta numeric;
  v_penalty numeric;
  v_responsibility numeric;
  v_cleanliness numeric;
begin
  -- --- validate p_stats ---------------------------------------------------
  if p_stats is null or jsonb_typeof(p_stats) <> 'object' then
    raise exception 'invalid_stats';
  end if;

  if not (
    p_stats ? 'action_points'
    and p_stats ? 'disposed_trash'
    and p_stats ? 'completed_wipes'
    and p_stats ? 'completed_tidies'
    and p_stats ? 'completed_returns'
    and p_stats ? 'completed_spots'
  ) then
    raise exception 'invalid_stats';
  end if;

  if jsonb_typeof(p_stats -> 'action_points') <> 'number'
     or jsonb_typeof(p_stats -> 'disposed_trash') <> 'number'
     or jsonb_typeof(p_stats -> 'completed_wipes') <> 'number'
     or jsonb_typeof(p_stats -> 'completed_tidies') <> 'number'
     or jsonb_typeof(p_stats -> 'completed_returns') <> 'number'
     or jsonb_typeof(p_stats -> 'completed_spots') <> 'number' then
    raise exception 'invalid_stats';
  end if;

  v_action_points := (p_stats ->> 'action_points')::numeric;
  v_disposed_trash := (p_stats ->> 'disposed_trash')::numeric;
  v_completed_wipes := (p_stats ->> 'completed_wipes')::numeric;
  v_completed_tidies := (p_stats ->> 'completed_tidies')::numeric;
  v_completed_returns := (p_stats ->> 'completed_returns')::numeric;
  v_completed_spots := (p_stats ->> 'completed_spots')::numeric;

  if v_action_points <> trunc(v_action_points)
     or v_action_points < 0 or v_action_points > c_max_action_points
     or v_disposed_trash <> trunc(v_disposed_trash)
     or v_disposed_trash < 0 or v_disposed_trash > c_total_trash
     or v_completed_wipes <> trunc(v_completed_wipes)
     or v_completed_wipes < 0 or v_completed_wipes > c_total_wipes
     or v_completed_tidies <> trunc(v_completed_tidies)
     or v_completed_tidies < 0 or v_completed_tidies > c_total_tidies
     or v_completed_returns <> trunc(v_completed_returns)
     or v_completed_returns < 0 or v_completed_returns > c_total_returns
     or v_completed_spots <> trunc(v_completed_spots)
     or v_completed_spots < 0 or v_completed_spots > c_total_spots then
    raise exception 'invalid_stats';
  end if;

  -- --- DB-derived components ---------------------------------------------
  select coalesce(sum(a.score_awarded), 0)
    into v_choice_delta
    from public.user_answers a
   where a.session_id = p_session_id;

  select coalesce(sum(o.cleanliness_penalty), 0)
    into v_penalty
    from public.user_answers a
    join public.answer_options o on o.id = a.selected_option
   where a.session_id = p_session_id;

  -- --- responsibility -----------------------------------------------------
  v_responsibility :=
    30
    + greatest(0, least(1, v_action_points / c_max_action_points)) * 40
    + v_choice_delta;
  v_responsibility := greatest(0, least(100, round(v_responsibility)));

  -- --- cleanliness --------------------------------------------------------
  v_cleanliness :=
    30
    + (least(v_disposed_trash, c_total_trash) / c_total_trash) * 32
    + (least(v_completed_wipes, c_total_wipes) / c_total_wipes) * 7
    + (least(v_completed_tidies, c_total_tidies) / c_total_tidies) * 8
    + (least(v_completed_returns, c_total_returns) / c_total_returns) * 8
    + (least(v_completed_spots, c_total_spots) / c_total_spots) * 15
    - v_penalty;
  v_cleanliness := greatest(0, least(100, round(v_cleanliness)));

  responsibility_score := v_responsibility::int;
  cleanliness_score := v_cleanliness::int;
  -- Backend-defined composite: average of the two 0..100 scores.
  total_score := round((v_responsibility + v_cleanliness) / 2)::int;
  completed_spots := v_completed_spots::int;
  final_grade := case
    when v_responsibility >= 90 then 'S'
    when v_responsibility >= 80 then 'A'
    when v_responsibility >= 65 then 'B'
    when v_responsibility >= 50 then 'C'
    else 'D'
  end;
  return next;
end;
$$;

-- Inserts every achievement whose criteria the completion satisfies and
-- returns only the ids that were actually inserted (ON CONFLICT skips the
-- rest, and RETURNING only yields inserted rows).
create function public.award_achievements(
  p_user_id uuid,
  p_session_id uuid,
  p_responsibility int,
  p_cleanliness int,
  p_completed_spots int,
  p_total int
)
returns text[]
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_awarded text[];
begin
  with criteria as (
    select a.id
      from public.achievements a
     where (a.id = 'eco_hero' and p_cleanliness >= 90)
        or (a.id = 'responsible_student'
            and p_completed_spots >= 6 and p_responsibility >= 65)
        or (a.id = 'perfect_day'
            and p_responsibility >= 100 and p_cleanliness >= 100)
        or (a.id = 'good_samaritan' and p_responsibility >= 80)
  ), inserted as (
    insert into public.user_achievements (user_id, achievement_id, session_id)
    select p_user_id, c.id, p_session_id
      from criteria c
    on conflict (user_id, achievement_id) do nothing
    returning achievement_id
  )
  select coalesce(array_agg(achievement_id), '{}'::text[])
    into v_awarded
    from inserted;

  return v_awarded;
end;
$$;

create function public.start_game_session(p_pre_survey text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_session_id uuid;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  -- Only one active session per player: abandon the previous one.
  update public.game_sessions
     set status = 'abandoned'
   where user_id = v_user_id
     and status = 'in_progress';

  insert into public.game_sessions (user_id)
  values (v_user_id)
  returning id into v_session_id;

  if p_pre_survey is not null and p_pre_survey in ('ya_selalu', 'kadang', 'belum') then
    insert into public.user_surveys (user_id, session_id, phase, answer)
    values (v_user_id, v_session_id, 'pre', p_pre_survey)
    on conflict (session_id, phase) do nothing;
  end if;

  return jsonb_build_object('session_id', v_session_id);
end;
$$;

create function public.submit_answer(
  p_session_id uuid,
  p_question_id text,
  p_option_label text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_session public.game_sessions%rowtype;
  v_option public.answer_options%rowtype;
  v_answer_id uuid;
  v_answer_order int;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_session
    from public.game_sessions
   where id = p_session_id
   for update;

  if not found or v_session.user_id <> v_user_id then
    raise exception 'session_not_found';
  end if;

  if v_session.status <> 'in_progress' then
    raise exception 'session_not_active';
  end if;

  select * into v_option
    from public.answer_options
   where question_id = p_question_id
     and label = p_option_label;

  if not found then
    raise exception 'option_not_found';
  end if;

  select coalesce(max(answer_order), 0) + 1
    into v_answer_order
    from public.user_answers
   where session_id = p_session_id;

  begin
    insert into public.user_answers
      (session_id, question_id, selected_option, score_awarded, answer_order)
    values
      (p_session_id, p_question_id, v_option.id, v_option.score_delta, v_answer_order)
    returning id into v_answer_id;
  exception
    when unique_violation then
      raise exception 'already_answered';
  end;

  return jsonb_build_object(
    'answer_id', v_answer_id,
    'score_delta', v_option.score_delta,
    'cleanliness_penalty', v_option.cleanliness_penalty,
    'answer_order', v_answer_order
  );
end;
$$;

create function public.abandon_game_session(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    return false;
  end if;

  update public.game_sessions
     set status = 'abandoned'
   where id = p_session_id
     and user_id = v_user_id
     and status = 'in_progress';

  return found;
end;
$$;

create function public.complete_game_session(p_session_id uuid, p_stats jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_session public.game_sessions%rowtype;
  v_result public.game_results%rowtype;
  v_scores record;
  v_achievements text[] := '{}'::text[];
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_session
    from public.game_sessions
   where id = p_session_id
   for update;

  if not found or v_session.user_id <> v_user_id then
    raise exception 'session_not_found';
  end if;

  if v_session.status = 'abandoned' then
    raise exception 'session_not_active';
  end if;

  -- Validates p_stats and derives deltas/penalties from recorded answers.
  select * into v_scores
    from public.calculate_final_scores(p_session_id, p_stats);

  -- Idempotent replay: never recompute or overwrite a stored result.
  if v_session.status = 'completed' then
    select * into v_result
      from public.game_results
     where session_id = p_session_id;

    if not found then
      raise exception 'result_not_found';
    end if;

    v_achievements := public.award_achievements(
      v_user_id,
      p_session_id,
      v_result.responsibility_score,
      v_result.cleanliness_score,
      v_result.completed_spots,
      v_result.total_score
    );

    return jsonb_build_object(
      'session_id', v_result.session_id,
      'total_score', v_result.total_score,
      'responsibility_score', v_result.responsibility_score,
      'cleanliness_score', v_result.cleanliness_score,
      'completed_spots', v_result.completed_spots,
      'final_grade', v_result.final_grade,
      'achievements', to_jsonb(v_achievements)
    );
  end if;

  update public.game_sessions
     set status = 'completed',
         completed_at = now(),
         total_score = v_scores.total_score,
         final_grade = v_scores.final_grade,
         responsibility_score = v_scores.responsibility_score,
         cleanliness_score = v_scores.cleanliness_score,
         completed_spots = v_scores.completed_spots
   where id = p_session_id;

  insert into public.game_results
    (session_id, user_id, total_score, responsibility_score,
     cleanliness_score, completed_spots, final_grade)
  values
    (p_session_id, v_user_id, v_scores.total_score, v_scores.responsibility_score,
     v_scores.cleanliness_score, v_scores.completed_spots, v_scores.final_grade)
  returning * into v_result;

  v_achievements := public.award_achievements(
    v_user_id,
    p_session_id,
    v_scores.responsibility_score,
    v_scores.cleanliness_score,
    v_scores.completed_spots,
    v_scores.total_score
  );

  return jsonb_build_object(
    'session_id', p_session_id,
    'total_score', v_scores.total_score,
    'responsibility_score', v_scores.responsibility_score,
    'cleanliness_score', v_scores.cleanliness_score,
    'completed_spots', v_scores.completed_spots,
    'final_grade', v_scores.final_grade,
    'achievements', to_jsonb(v_achievements)
  );
end;
$$;
