-- 20261217090500_rls_and_grants.sql
-- Row Level Security, table privileges and function EXECUTE grants.
-- All writes to sessions/results go through SECURITY DEFINER RPCs.

-- ---------------------------------------------------------------------------
-- RLS: enabled on all 11 tables
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.game_sessions enable row level security;
alter table public.chapters enable row level security;
alter table public.questions enable row level security;
alter table public.answer_options enable row level security;
alter table public.user_answers enable row level security;
alter table public.game_results enable row level security;
alter table public.user_surveys enable row level security;
alter table public.user_reflections enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;

-- profiles: public read, owner-only update (role is protected by column grants)
create policy profiles_select_public
  on public.profiles for select
  to anon, authenticated
  using (true);

create policy profiles_update_own
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- game_sessions: owner-only read; writes only via RPC
create policy game_sessions_select_own
  on public.game_sessions for select
  to authenticated
  using (user_id = auth.uid());

-- content tables: public read-only
create policy chapters_select_public
  on public.chapters for select
  to anon, authenticated
  using (true);

create policy questions_select_public
  on public.questions for select
  to anon, authenticated
  using (true);

create policy answer_options_select_public
  on public.answer_options for select
  to anon, authenticated
  using (true);

create policy achievements_select_public
  on public.achievements for select
  to anon, authenticated
  using (true);

-- user_answers: owner-only read; writes only via RPC
create policy user_answers_select_own
  on public.user_answers for select
  to authenticated
  using (
    exists (
      select 1
        from public.game_sessions s
       where s.id = user_answers.session_id
         and s.user_id = auth.uid()
    )
  );

-- game_results: public (signed-in) read; writes only via RPC
create policy game_results_select_authenticated
  on public.game_results for select
  to authenticated
  using (true);

-- user_surveys: owner-only CRUD
create policy user_surveys_select_own
  on public.user_surveys for select
  to authenticated
  using (user_id = auth.uid());

create policy user_surveys_insert_own
  on public.user_surveys for insert
  to authenticated
  with check (user_id = auth.uid());

create policy user_surveys_update_own
  on public.user_surveys for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy user_surveys_delete_own
  on public.user_surveys for delete
  to authenticated
  using (user_id = auth.uid());

-- user_reflections: owner-only read/write
create policy user_reflections_select_own
  on public.user_reflections for select
  to authenticated
  using (user_id = auth.uid());

create policy user_reflections_insert_own
  on public.user_reflections for insert
  to authenticated
  with check (user_id = auth.uid());

create policy user_reflections_update_own
  on public.user_reflections for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- user_achievements: public showcase for signed-in players
create policy user_achievements_select_authenticated
  on public.user_achievements for select
  to authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- Table grants
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

-- profiles
grant select on public.profiles to anon, authenticated;
revoke update on public.profiles from authenticated;
grant update (username, display_name, avatar_url, share_answers)
  on public.profiles to authenticated;

-- sessions / answers / results: read only for clients
grant select on public.game_sessions to authenticated;
grant select on public.user_answers to authenticated;
grant select on public.game_results to authenticated;

-- player-authored rows
grant select, insert, update, delete on public.user_surveys to authenticated;
grant select, insert, update on public.user_reflections to authenticated;

-- content + showcase
grant select on public.achievements to anon, authenticated;
grant select on public.user_achievements to authenticated;
grant select on public.chapters to anon, authenticated;
grant select on public.questions to anon, authenticated;
grant select on public.answer_options to anon, authenticated;

-- service_role keeps full access (Supabase convention)
grant all on public.profiles to service_role;
grant all on public.game_sessions to service_role;
grant all on public.chapters to service_role;
grant all on public.questions to service_role;
grant all on public.answer_options to service_role;
grant all on public.user_answers to service_role;
grant all on public.game_results to service_role;
grant all on public.user_surveys to service_role;
grant all on public.user_reflections to service_role;
grant all on public.achievements to service_role;
grant all on public.user_achievements to service_role;

-- ---------------------------------------------------------------------------
-- Function grants
-- ---------------------------------------------------------------------------
-- Public RPC surface
revoke all on function public.start_game_session(text) from public;
grant execute on function public.start_game_session(text) to anon, authenticated, service_role;

revoke all on function public.submit_answer(uuid, text, text) from public;
grant execute on function public.submit_answer(uuid, text, text) to anon, authenticated, service_role;

revoke all on function public.abandon_game_session(uuid) from public;
grant execute on function public.abandon_game_session(uuid) to anon, authenticated, service_role;

revoke all on function public.complete_game_session(uuid, jsonb) from public;
grant execute on function public.complete_game_session(uuid, jsonb) to anon, authenticated, service_role;

revoke all on function public.get_leaderboard(text) from public;
grant execute on function public.get_leaderboard(text) to anon, authenticated, service_role;

revoke all on function public.get_player_stats(uuid) from public;
grant execute on function public.get_player_stats(uuid) to anon, authenticated, service_role;

revoke all on function public.get_public_session_answers(uuid) from public;
grant execute on function public.get_public_session_answers(uuid) to anon, authenticated, service_role;

revoke all on function public.get_public_reflections(uuid) from public;
grant execute on function public.get_public_reflections(uuid) to anon, authenticated, service_role;

revoke all on function public.get_admin_analytics() from public;
grant execute on function public.get_admin_analytics() to anon, authenticated, service_role;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- Internal helpers: not callable by clients.
revoke all on function public.calculate_final_scores(uuid, jsonb) from public;
grant execute on function public.calculate_final_scores(uuid, jsonb) to service_role;

revoke all on function public.award_achievements(uuid, uuid, int, int, int, int) from public;
grant execute on function public.award_achievements(uuid, uuid, int, int, int, int) to service_role;

revoke all on function public.handle_new_user() from public;
revoke all on function public.set_updated_at() from public;
