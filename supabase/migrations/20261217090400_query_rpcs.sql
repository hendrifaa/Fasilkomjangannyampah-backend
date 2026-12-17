-- 20261217090400_query_rpcs.sql
-- Read-side RPCs: leaderboard, player stats, public answers/reflections,
-- admin analytics. Shapes match src/backend/types.ts exactly.

-- ---------------------------------------------------------------------------
-- is_admin() -- used by get_admin_analytics (and any future admin policy)
-- ---------------------------------------------------------------------------
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.profiles
     where id = auth.uid()
       and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- get_leaderboard
-- ---------------------------------------------------------------------------
create function public.get_leaderboard(p_period text default 'all')
returns table (
  rank int,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  best_score int,
  final_grade text,
  completed_games int,
  achieved_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if p_period is null or p_period not in ('all', 'week', 'day') then
    raise exception 'invalid_period';
  end if;

  return query
  with windowed as (
    select gr.user_id,
           gr.total_score,
           gr.final_grade,
           gr.created_at,
           gs.completed_at
      from public.game_results gr
      join public.game_sessions gs on gs.id = gr.session_id
     where gs.completed_at is not null
       and (
         p_period = 'all'
         or (p_period = 'week' and gs.completed_at >= now() - interval '7 days')
         or (p_period = 'day' and gs.completed_at >= now() - interval '24 hours')
       )
  ),
  best as (
    select w.user_id, max(w.total_score) as best_score
      from windowed w
     group by w.user_id
  ),
  best_rows as (
    select distinct on (w.user_id)
           w.user_id,
           w.total_score as best_score,
           w.final_grade,
           w.created_at as achieved_at
      from windowed w
      join best b
        on b.user_id = w.user_id
       and b.best_score = w.total_score
     order by w.user_id, w.created_at asc, w.completed_at asc
  )
  select
    (row_number() over (
       order by br.best_score desc, br.achieved_at asc, p.username asc
     ))::int as rank,
    br.user_id,
    p.username,
    p.display_name,
    p.avatar_url,
    br.best_score,
    br.final_grade::text,
    (select count(*)::int
       from public.game_sessions s2
      where s2.user_id = br.user_id
        and s2.status = 'completed') as completed_games,
    br.achieved_at
  from best_rows br
  join public.profiles p on p.id = br.user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- get_player_stats -> PlayerStats
-- ---------------------------------------------------------------------------
create function public.get_player_stats(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_total_games int;
  v_completed_games int;
  v_abandoned_games int;
  v_in_progress_games int;
  v_highest_score int;
  v_average_score int;
  v_best_grade text;
  v_best_responsibility int;
  v_best_cleanliness int;
  v_total_completed_spots int;
  v_pre_avg numeric;
  v_post_avg numeric;
  v_pre_count int;
  v_post_count int;
  v_survey jsonb;
begin
  select count(*),
         count(*) filter (where status = 'completed'),
         count(*) filter (where status = 'abandoned'),
         count(*) filter (where status = 'in_progress')
    into v_total_games, v_completed_games, v_abandoned_games, v_in_progress_games
    from public.game_sessions
   where user_id = p_user_id;

  select max(total_score),
         round(avg(total_score))::int,
         max(responsibility_score),
         max(cleanliness_score),
         coalesce(sum(completed_spots), 0)::int
    into v_highest_score, v_average_score,
         v_best_responsibility, v_best_cleanliness,
         v_total_completed_spots
    from public.game_results
   where user_id = p_user_id;

  select final_grade
    into v_best_grade
    from public.game_results
   where user_id = p_user_id
   order by case final_grade
              when 'S' then 1
              when 'A' then 2
              when 'B' then 3
              when 'C' then 4
              else 5
            end
   limit 1;

  -- Survey comparison is private: only the owner receives it.
  if v_caller is not null and p_user_id = v_caller then
    select avg(case answer when 'ya_selalu' then 2 when 'kadang' then 1 else 0 end)
             filter (where phase = 'pre'),
           avg(case answer when 'ya_selalu' then 2 when 'kadang' then 1 else 0 end)
             filter (where phase = 'post'),
           count(*) filter (where phase = 'pre'),
           count(*) filter (where phase = 'post')
      into v_pre_avg, v_post_avg, v_pre_count, v_post_count
      from public.user_surveys
     where user_id = p_user_id;

    v_survey := jsonb_build_object(
      'pre_average', case when v_pre_avg is null then null else round(v_pre_avg, 2) end,
      'post_average', case when v_post_avg is null then null else round(v_post_avg, 2) end,
      'delta', case
                 when v_pre_avg is null or v_post_avg is null then null
                 else round(v_post_avg - v_pre_avg, 2)
               end,
      'pre_count', v_pre_count,
      'post_count', v_post_count
    );
  else
    v_survey := 'null'::jsonb;
  end if;

  return jsonb_build_object(
    'user_id', p_user_id,
    'total_games', v_total_games,
    'completed_games', v_completed_games,
    'abandoned_games', v_abandoned_games,
    'in_progress_games', v_in_progress_games,
    'highest_score', v_highest_score,
    'average_score', v_average_score,
    'best_grade', v_best_grade,
    'best_responsibility', v_best_responsibility,
    'best_cleanliness', v_best_cleanliness,
    'total_completed_spots', v_total_completed_spots,
    'survey_comparison', v_survey
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- get_public_session_answers
-- ---------------------------------------------------------------------------
create function public.get_public_session_answers(p_session_id uuid)
returns table (
  question_id text,
  question_title text,
  option_label text,
  option_text text,
  score_delta int,
  answer_order int,
  answered_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_session public.game_sessions%rowtype;
  v_share boolean;
begin
  select * into v_session
    from public.game_sessions
   where id = p_session_id;

  if not found then
    return;
  end if;

  if v_caller is null or v_session.user_id <> v_caller then
    -- Non-owner: only completed sessions of players who opted in.
    if v_session.status <> 'completed' then
      return;
    end if;

    select share_answers into v_share
      from public.profiles
     where id = v_session.user_id;

    if not coalesce(v_share, false) then
      return;
    end if;
  end if;

  return query
  select a.question_id,
         q.prompt as question_title,
         o.label as option_label,
         o.text as option_text,
         a.score_awarded as score_delta,
         a.answer_order,
         a.answered_at
    from public.user_answers a
    join public.questions q on q.id = a.question_id
    join public.answer_options o on o.id = a.selected_option
   where a.session_id = p_session_id
   order by a.answer_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- get_public_reflections
-- ---------------------------------------------------------------------------
create function public.get_public_reflections(p_session_id uuid)
returns table (
  reflection_question text,
  reflection_answer text,
  is_public boolean,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_session public.game_sessions%rowtype;
begin
  select * into v_session
    from public.game_sessions
   where id = p_session_id;

  if not found then
    return;
  end if;

  if v_caller is not null and v_session.user_id = v_caller then
    -- Owner sees all of their own reflections.
    return query
    select r.reflection_question, r.reflection_answer, r.is_public, r.created_at
      from public.user_reflections r
     where r.session_id = p_session_id
     order by r.created_at;
  elsif v_session.status = 'completed' then
    -- Everyone else sees only public reflections of a completed session.
    return query
    select r.reflection_question, r.reflection_answer, r.is_public, r.created_at
      from public.user_reflections r
     where r.session_id = p_session_id
       and r.is_public
     order by r.created_at;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- get_admin_analytics -> AdminAnalytics
-- ---------------------------------------------------------------------------
create function public.get_admin_analytics()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;

  select jsonb_build_object(
    'total_players', (select count(*) from public.profiles),
    'total_sessions', (select count(*) from public.game_sessions),
    'completed_sessions', (select count(*) from public.game_sessions where status = 'completed'),
    'abandoned_sessions', (select count(*) from public.game_sessions where status = 'abandoned'),
    'in_progress_sessions', (select count(*) from public.game_sessions where status = 'in_progress'),
    'average_score', (select round(avg(total_score)::numeric, 1) from public.game_results),
    'average_responsibility', (select round(avg(responsibility_score)::numeric, 1) from public.game_results),
    'average_cleanliness', (select round(avg(cleanliness_score)::numeric, 1) from public.game_results),
    'top_answers', coalesce(
      (
        select jsonb_agg(
                 jsonb_build_object(
                   'question_id', t.question_id,
                   'option_label', t.option_label,
                   'option_text', t.option_text,
                   'pick_count', t.pick_count,
                   'pick_percent', t.pick_percent
                 )
                 order by t.question_id, t.pick_count desc, t.option_label
               )
          from (
            select a.question_id,
                   o.label as option_label,
                   o.text as option_text,
                   count(*) as pick_count,
                   round(
                     100.0 * count(*)
                       / sum(count(*)) over (partition by a.question_id),
                     1
                   ) as pick_percent
              from public.user_answers a
              join public.answer_options o on o.id = a.selected_option
             group by a.question_id, o.id, o.label, o.text
          ) t
      ),
      '[]'::jsonb
    )
  ) into v_result;

  return v_result;
end;
$$;
