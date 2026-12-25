-- Run this ONCE in Supabase (SQL Editor -> New query -> paste -> Run) if your database was set up
-- before the open-hand check and the new glove design. It keeps all existing data.

-- 1. Allow the new exercise names (open, lift, thumb) and keep the old ones for older sessions.
alter table public.sessions drop constraint if exists sessions_exercise_check;
alter table public.sessions add constraint sessions_exercise_check
  check (exercise in ('open', 'lift', 'thumb', 'fist', 'finger', 'pinch', 'range'));

-- 2. Store the open-hand check result (the recovery measurement).
alter table public.sessions add column if not exists hand_opening smallint[]
  check (hand_opening is null or cardinality(hand_opening) = 5);
