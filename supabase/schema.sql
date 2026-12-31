-- Rehab Glove: Postgres schema for Supabase
-- Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Row-level security means each signed-in user can only see and change their own rows.

-- ---------------------------------------------------------------- sessions
create table if not exists public.sessions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_id      text not null,                     -- id made by the app, so a session is never saved twice
  recorded_at    timestamptz not null,               -- when the exercise was done
  exercise       text not null,                      -- allowed names: see sessions_exercise_check below
  mode           text not null check (mode in ('assist', 'passive', 'active')),
  reps           integer not null check (reps >= 0),
  duration_sec   integer not null check (duration_sec >= 0),
  active_range   smallint[] not null check (cardinality(active_range) = 5),  -- % per finger, thumb..pinky (null = not measured)
  assist_pct     smallint[] not null check (cardinality(assist_pct) = 5),    -- % of each movement the glove finished
  independence   smallint check (independence between 0 and 100),           -- finger-by-finger exercise only
  stopped_early  boolean not null default false,
  created_at     timestamptz not null default now(),
  unique (user_id, client_id)
);

-- exercise names: the current opening exercises, plus the earlier design's names for older sessions.
-- Dropping and re-adding the rule also upgrades a table created before the glove was redesigned.
alter table public.sessions drop constraint if exists sessions_exercise_check;
alter table public.sessions add constraint sessions_exercise_check
  check (exercise in ('open', 'lift', 'thumb', 'fist', 'finger', 'pinch', 'range'));

-- open-hand check result: widest own opening % per finger, thumb..pinky (null = check not finished).
-- This is the recovery measurement. "add column if not exists" also upgrades an existing table.
alter table public.sessions add column if not exists hand_opening smallint[]
  check (hand_opening is null or cardinality(hand_opening) = 5);

create index if not exists sessions_user_time on public.sessions (user_id, recorded_at);

alter table public.sessions enable row level security;

drop policy if exists "read own sessions" on public.sessions;
drop policy if exists "add own sessions" on public.sessions;
drop policy if exists "change own sessions" on public.sessions;
drop policy if exists "delete own sessions" on public.sessions;
create policy "read own sessions"   on public.sessions for select using (auth.uid() = user_id);
create policy "add own sessions"    on public.sessions for insert with check (auth.uid() = user_id);
create policy "change own sessions" on public.sessions for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "delete own sessions" on public.sessions for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name text,                                  -- use a participant ID (e.g. P1), not a real name
  hand        text not null default 'right' check (hand in ('left', 'right')),
  goal        smallint not null default 80 check (goal between 30 and 100),
  hand_answers jsonb,                                 -- answers to the hand questions (sets how far the glove opens)
  updated_at  timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "read own profile" on public.profiles;
drop policy if exists "add own profile" on public.profiles;
drop policy if exists "change own profile" on public.profiles;
create policy "read own profile"   on public.profiles for select using (auth.uid() = user_id);
create policy "add own profile"    on public.profiles for insert with check (auth.uid() = user_id);
create policy "change own profile" on public.profiles for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------- access for signed-in users
-- Newer Supabase projects don't give the app's roles access to new tables automatically.
-- Signed-in users ("authenticated") may use both tables; the row-level security policies above
-- still limit each person to their own rows. Signed-out visitors ("anon") get no access.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.sessions to authenticated;
grant select, insert, update on public.profiles to authenticated;
revoke all on public.sessions, public.profiles from anon;
