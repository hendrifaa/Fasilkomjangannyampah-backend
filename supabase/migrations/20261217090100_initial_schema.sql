-- 20261217090100_initial_schema.sql
-- Core schema for the "Tinggalkan yang Baik" campus ethics game.
-- Contract: src/backend/types.ts (table/column names are authoritative).

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null
    check (char_length(display_name) between 1 and 50),
  avatar_url text null,
  role text not null default 'user'
    check (role in ('user', 'admin')),
  share_answers boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- game_sessions
-- ---------------------------------------------------------------------------
create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null default now(),
  completed_at timestamptz null,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed', 'abandoned')),
  total_score int null check (total_score between 0 and 100),
  final_grade text null check (final_grade in ('S', 'A', 'B', 'C', 'D')),
  responsibility_score int null check (responsibility_score between 0 and 100),
  cleanliness_score int null check (cleanliness_score between 0 and 100),
  completed_spots int null check (completed_spots between 0 and 6)
);

create index game_sessions_user_started_idx
  on public.game_sessions (user_id, started_at desc);

create index game_sessions_in_progress_idx
  on public.game_sessions (status)
  where status = 'in_progress';

-- ---------------------------------------------------------------------------
-- chapters / questions / answer_options (seeded content)
-- ---------------------------------------------------------------------------
create table public.chapters (
  id text primary key,
  sort_order int not null unique,
  title text not null,
  subtitle text null
);

create table public.questions (
  id text primary key,
  chapter_id text not null references public.chapters (id),
  prompt text not null,
  sort_order int not null unique
);

create table public.answer_options (
  id text primary key,
  question_id text not null references public.questions (id) on delete cascade,
  label text not null check (label in ('A', 'B', 'C')),
  text text not null,
  quality text not null check (quality in ('best', 'middle', 'bad', 'worst')),
  score_delta int not null,
  cleanliness_penalty int not null default 0 check (cleanliness_penalty >= 0),
  world_effect text not null,
  reflection_note text not null,
  sort_order int not null,
  unique (question_id, label)
);

-- ---------------------------------------------------------------------------
-- user_answers
-- ---------------------------------------------------------------------------
create table public.user_answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions (id) on delete cascade,
  question_id text not null references public.questions (id),
  selected_option text not null references public.answer_options (id),
  score_awarded int not null,
  answer_order int not null check (answer_order >= 1),
  answered_at timestamptz not null default now(),
  unique (session_id, question_id),
  unique (session_id, answer_order)
);

create index user_answers_session_idx on public.user_answers (session_id);

-- ---------------------------------------------------------------------------
-- game_results (written only by complete_game_session)
-- ---------------------------------------------------------------------------
create table public.game_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.game_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  total_score int not null check (total_score between 0 and 100),
  responsibility_score int not null check (responsibility_score between 0 and 100),
  cleanliness_score int not null check (cleanliness_score between 0 and 100),
  completed_spots int not null check (completed_spots between 0 and 6),
  final_grade text not null check (final_grade in ('S', 'A', 'B', 'C', 'D')),
  created_at timestamptz not null default now()
);

create index game_results_user_created_idx
  on public.game_results (user_id, created_at desc);

create index game_results_total_score_idx
  on public.game_results (total_score desc);

-- ---------------------------------------------------------------------------
-- user_surveys
-- ---------------------------------------------------------------------------
create table public.user_surveys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null references public.game_sessions (id) on delete cascade,
  phase text not null check (phase in ('pre', 'post')),
  answer text not null check (answer in ('ya_selalu', 'kadang', 'belum')),
  created_at timestamptz default now(),
  unique (session_id, phase)
);

create index user_surveys_user_idx on public.user_surveys (user_id);

-- ---------------------------------------------------------------------------
-- user_reflections
-- ---------------------------------------------------------------------------
create table public.user_reflections (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reflection_question text not null
    check (reflection_question in ('feelingOthersTrash', 'habitToChange', 'whyUserResponsibility')),
  reflection_answer text not null
    check (char_length(reflection_answer) <= 2000),
  is_public boolean not null default false,
  created_at timestamptz default now(),
  unique (session_id, reflection_question)
);

-- ---------------------------------------------------------------------------
-- achievements
-- ---------------------------------------------------------------------------
create table public.achievements (
  id text primary key,
  name text not null,
  description text not null,
  icon text not null
);

create table public.user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  achievement_id text not null references public.achievements (id),
  session_id uuid null references public.game_sessions (id) on delete set null,
  earned_at timestamptz not null default now(),
  unique (user_id, achievement_id)
);

create index user_achievements_user_idx on public.user_achievements (user_id);

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- profile provisioning for new auth users
-- ---------------------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email_local text;
  v_base text;
  v_username text;
  v_display text;
  v_attempt int := 0;
begin
  -- Fallback chain: raw_user_meta_data.username -> email local-part.
  v_email_local := lower(coalesce(split_part(coalesce(new.email, ''), '@', 1), ''));
  v_base := coalesce(new.raw_user_meta_data ->> 'username', '');
  if btrim(v_base) = '' then
    v_base := v_email_local;
  end if;

  -- Sanitise to the profiles.username CHECK: ^[a-z0-9_]{3,20}$
  v_base := lower(v_base);
  v_base := regexp_replace(v_base, '[^a-z0-9_]', '', 'g');
  v_base := left(v_base, 20);
  if length(v_base) < 3 then
    v_base := left(v_base || 'user', 20);
  end if;

  v_username := v_base;

  -- On conflict append a random suffix, at most 5 attempts.
  while exists (select 1 from public.profiles p where p.username = v_username) loop
    v_attempt := v_attempt + 1;
    if v_attempt > 5 then
      -- Defensive fallback; practically unreachable.
      v_username := left(
        left(v_base, 7) || '_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
        20
      );
      exit;
    end if;
    v_username := left(
      left(v_base, 13) || '_' || substr(md5(random()::text || clock_timestamp()::text), 1, 6),
      20
    );
  end loop;

  -- Fallback chain: raw_user_meta_data.display_name -> username.
  v_display := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    v_username
  );
  v_display := left(v_display, 50);
  if v_display = '' then
    v_display := v_username;
  end if;

  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, v_display)
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
