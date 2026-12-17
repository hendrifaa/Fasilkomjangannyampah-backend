-- =============================================================================
-- Admin survey analytics
-- =============================================================================
-- Adds admin-only, read-only reporting on top of the existing survey tables:
--
--   public.user_surveys     (phase: 'pre' | 'post', answer: 'ya_selalu' |
--                            'kadang' | 'belum')
--   public.user_reflections (reflection_question + free-text answer)
--
-- Why new functions instead of direct table reads
-- -----------------------------------------------
-- Both tables are protected by owner-only RLS policies:
--
--   user_surveys_select_own      -> user_id = auth.uid()
--   user_reflections_select_own  -> user_id = auth.uid()
--
-- There is deliberately no "admin can read everything" policy, so an
-- administrator logged in through the normal client cannot read other
-- players' survey rows directly. These SECURITY DEFINER functions are the
-- only sanctioned path: each one checks public.is_admin() first and raises
-- 'not_admin' otherwise, so a non-admin can never read the data even though
-- the function body runs with elevated privileges.
--
-- No table is created, altered or dropped. No existing row is touched.
-- =============================================================================


-- ---------------------------------------------------------------------------
-- Supporting indexes for the date filters used by the dashboard
-- ---------------------------------------------------------------------------
create index if not exists user_surveys_created_idx
  on public.user_surveys (created_at);

create index if not exists user_reflections_created_idx
  on public.user_reflections (created_at);


-- ---------------------------------------------------------------------------
-- get_admin_survey_analytics(p_from, p_to) -> jsonb
--
-- Aggregate dashboard payload. p_from / p_to are optional inclusive bounds on
-- created_at; omitting them means "everything up to now".
-- ---------------------------------------------------------------------------
create or replace function public.get_admin_survey_analytics(
  p_from timestamptz default null,
  p_to   timestamptz default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_from timestamptz := coalesce(p_from, 'epoch'::timestamptz);
  v_to   timestamptz := coalesce(p_to, now());
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;

  if v_to < v_from then
    raise exception 'invalid_range';
  end if;

  with opts(answer, sort_order) as (
    values ('ya_selalu', 1), ('kadang', 2), ('belum', 3)
  ),
  filtered as (
    select s.*
      from public.user_surveys s
     where s.created_at >= v_from
       and s.created_at <= v_to
  ),
  counts as (
    select
      count(*)                                as total_answers,
      count(*) filter (where phase = 'pre')   as pre_count,
      count(*) filter (where phase = 'post')  as post_count,
      count(distinct user_id)                 as respondents
      from filtered
  ),
  pre_raw as (
    select answer, count(*) as n
      from filtered
     where phase = 'pre'
     group by answer
  ),
  post_raw as (
    select answer, count(*) as n
      from filtered
     where phase = 'post'
     group by answer
  ),
  pre_dist as (
    select
      o.answer,
      o.sort_order,
      coalesce(r.n, 0) as n,
      case
        when sum(coalesce(r.n, 0)) over () > 0
        then round(100.0 * coalesce(r.n, 0) / sum(coalesce(r.n, 0)) over (), 1)
        else 0
      end as pct
      from opts o
      left join pre_raw r on r.answer = o.answer
  ),
  post_dist as (
    select
      o.answer,
      o.sort_order,
      coalesce(r.n, 0) as n,
      case
        when sum(coalesce(r.n, 0)) over () > 0
        then round(100.0 * coalesce(r.n, 0) / sum(coalesce(r.n, 0)) over (), 1)
        else 0
      end as pct
      from opts o
      left join post_raw r on r.answer = o.answer
  ),
  -- Sessions that answered both phases: the only rows where a before/after
  -- comparison is meaningful.
  paired as (
    select
      pre.user_id,
      pre.session_id,
      pre.answer  as pre_answer,
      post.answer as post_answer
      from filtered pre
      join filtered post
        on post.session_id = pre.session_id
       and post.user_id    = pre.user_id
       and post.phase      = 'post'
     where pre.phase = 'pre'
  ),
  paired_agg as (
    select
      count(*) as paired_count,
      round(avg(case pre_answer
                  when 'ya_selalu' then 2 when 'kadang' then 1 else 0 end), 2)
        as pre_avg,
      round(avg(case post_answer
                  when 'ya_selalu' then 2 when 'kadang' then 1 else 0 end), 2)
        as post_avg
      from paired
  ),
  transitions as (
    select pre_answer, post_answer, count(*) as n
      from paired
     group by pre_answer, post_answer
  ),
  refs as (
    select r.*
      from public.user_reflections r
     where r.created_at >= v_from
       and r.created_at <= v_to
  ),
  ref_counts as (
    select
      count(*)                              as total,
      count(*) filter (where is_public)     as public_count,
      count(distinct session_id)            as sessions
      from refs
  ),
  ref_by_question as (
    select reflection_question, count(*) as n
      from refs
     group by reflection_question
  ),
  -- Survey answers joined to the finished game of the same session. Only
  -- completed sessions have a game_results row, so this comparison covers
  -- exactly the players whose run actually produced a score.
  by_pre_answer as (
    select
      s.answer,
      count(distinct s.user_id)                        as players,
      round(avg(gr.total_score)::numeric, 1)           as avg_total,
      round(avg(gr.responsibility_score)::numeric, 1)  as avg_responsibility,
      round(avg(gr.cleanliness_score)::numeric, 1)     as avg_cleanliness
      from filtered s
      join public.game_results gr on gr.session_id = s.session_id
     where s.phase = 'pre'
     group by s.answer
  ),
  respondents_scores as (
    select
      count(distinct gr.user_id)              as n,
      round(avg(gr.total_score)::numeric, 1)  as avg_total
      from filtered s
      join public.game_results gr on gr.session_id = s.session_id
  ),
  non_respondents_scores as (
    select
      count(distinct gr.user_id)              as n,
      round(avg(gr.total_score)::numeric, 1)  as avg_total
      from public.game_results gr
     where not exists (
       select 1 from filtered s where s.session_id = gr.session_id
     )
  ),
  trend as (
    select
      to_char((created_at at time zone 'Asia/Jakarta')::date, 'YYYY-MM-DD') as day,
      count(*) filter (where phase = 'pre')  as pre,
      count(*) filter (where phase = 'post') as post
      from filtered
     group by 1
     order by 1 desc
     limit 30
  )
  select jsonb_build_object(
    'range', jsonb_build_object('from', v_from, 'to', v_to),
    'summary', jsonb_build_object(
      'total_respondents', (select respondents   from counts),
      'total_answers',     (select total_answers from counts),
      'pre_count',         (select pre_count     from counts),
      'post_count',        (select post_count    from counts),
      'completed_surveys', (select paired_count  from paired_agg)
    ),
    'pre_distribution', coalesce((
      select jsonb_agg(jsonb_build_object(
               'answer',  answer,
               'count',   n,
               'percent', pct
             ) order by sort_order)
        from pre_dist
    ), '[]'::jsonb),
    'post_distribution', coalesce((
      select jsonb_agg(jsonb_build_object(
               'answer',  answer,
               'count',   n,
               'percent', pct
             ) order by sort_order)
        from post_dist
    ), '[]'::jsonb),
    'awareness', jsonb_build_object(
      'pre_average',  (select pre_avg      from paired_agg),
      'post_average', (select post_avg     from paired_agg),
      'delta',        (select case
                         when pre_avg is null or post_avg is null then null
                         else round(post_avg - pre_avg, 2)
                       end from paired_agg),
      'paired_count', (select paired_count from paired_agg)
    ),
    'transitions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pre_answer',  pre_answer,
               'post_answer', post_answer,
               'count',       n
             ) order by
               case pre_answer
                 when 'ya_selalu' then 1 when 'kadang' then 2 else 3 end,
               case post_answer
                 when 'ya_selalu' then 1 when 'kadang' then 2 else 3 end)
        from transitions
    ), '[]'::jsonb),
    'reflections', jsonb_build_object(
      'total',        (select total        from ref_counts),
      'public_count', (select public_count from ref_counts),
      'sessions',     (select sessions     from ref_counts),
      'by_question',  coalesce((
        select jsonb_agg(jsonb_build_object(
                 'question', reflection_question,
                 'count',    n
               ) order by reflection_question)
          from ref_by_question
      ), '[]'::jsonb)
    ),
    'survey_vs_gameplay', jsonb_build_object(
      'respondents', jsonb_build_object(
        'count',               (select n         from respondents_scores),
        'average_total_score', (select avg_total from respondents_scores)
      ),
      'non_respondents', jsonb_build_object(
        'count',               (select n         from non_respondents_scores),
        'average_total_score', (select avg_total from non_respondents_scores)
      ),
      'by_pre_answer', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'answer',                 answer,
                 'players',                players,
                 'average_total_score',    avg_total,
                 'average_responsibility', avg_responsibility,
                 'average_cleanliness',    avg_cleanliness
               ) order by
                 case answer
                   when 'ya_selalu' then 1 when 'kadang' then 2 else 3 end)
          from by_pre_answer
      ), '[]'::jsonb)
    ),
    'daily_trend', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', day, 'pre', pre, 'post', post
             ) order by day)
        from trend
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;


-- ---------------------------------------------------------------------------
-- get_admin_reflection_entries(filters...) -> jsonb
--
-- Paginated free-text reflections. Kept separate from the aggregate payload so
-- the dashboard can page through text without re-sending the summaries.
--
-- p_question     : null = all, otherwise one of the three allowed questions
-- p_public_only  : true = only rows the player marked public
-- ---------------------------------------------------------------------------
create or replace function public.get_admin_reflection_entries(
  p_from        timestamptz default null,
  p_to          timestamptz default null,
  p_question    text        default null,
  p_public_only boolean     default false,
  p_limit       int         default 25,
  p_offset      int         default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_from   timestamptz := coalesce(p_from, 'epoch'::timestamptz);
  v_to     timestamptz := coalesce(p_to, now());
  v_limit  int := coalesce(p_limit, 25);
  v_offset int := coalesce(p_offset, 0);
  v_total  int;
  v_items  jsonb;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;

  if v_to < v_from then
    raise exception 'invalid_range';
  end if;

  if p_question is not null
     and p_question not in ('feelingOthersTrash', 'habitToChange',
                            'whyUserResponsibility') then
    raise exception 'invalid_question';
  end if;

  if v_limit < 1 or v_limit > 200 then
    raise exception 'invalid_limit';
  end if;

  if v_offset < 0 then
    raise exception 'invalid_offset';
  end if;

  select count(*)::int
    into v_total
    from public.user_reflections r
   where r.created_at >= v_from
     and r.created_at <= v_to
     and (p_question is null or r.reflection_question = p_question)
     and (not coalesce(p_public_only, false) or r.is_public);

  select coalesce(jsonb_agg(item order by created_at desc, id), '[]'::jsonb)
    into v_items
    from (
      select
        r.id,
        r.created_at,
        jsonb_build_object(
          'id',                  r.id,
          'session_id',          r.session_id,
          'username',            p.username,
          'display_name',        p.display_name,
          'reflection_question', r.reflection_question,
          'reflection_answer',   r.reflection_answer,
          'is_public',           r.is_public,
          'created_at',          r.created_at
        ) as item
        from public.user_reflections r
        join public.profiles p on p.id = r.user_id
       where r.created_at >= v_from
         and r.created_at <= v_to
         and (p_question is null or r.reflection_question = p_question)
         and (not coalesce(p_public_only, false) or r.is_public)
       order by r.created_at desc, r.id
       limit v_limit
      offset v_offset
    ) page;

  return jsonb_build_object(
    'total',   v_total,
    'limit',   v_limit,
    'offset',  v_offset,
    'entries', v_items
  );
end;
$$;


-- ---------------------------------------------------------------------------
-- Function privileges
--   Both functions are admin-gated. Supabase grants EXECUTE on new functions
--   in schema public to anon/authenticated by default, so the explicit revoke
--   from anon is required on top of the revoke from PUBLIC - otherwise an
--   anonymous visitor could still call the function and probe it.
-- ---------------------------------------------------------------------------
revoke all on function public.get_admin_survey_analytics(timestamptz, timestamptz) from public;
revoke all on function public.get_admin_survey_analytics(timestamptz, timestamptz) from anon;
grant execute on function public.get_admin_survey_analytics(timestamptz, timestamptz) to authenticated, service_role;

revoke all on function public.get_admin_reflection_entries(timestamptz, timestamptz, text, boolean, int, int) from public;
revoke all on function public.get_admin_reflection_entries(timestamptz, timestamptz, text, boolean, int, int) from anon;
grant execute on function public.get_admin_reflection_entries(timestamptz, timestamptz, text, boolean, int, int) to authenticated, service_role;