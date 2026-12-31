-- Run this ONCE in Supabase (SQL Editor -> New query -> paste -> Run) if your database was set up
-- before the hand questions were added. It keeps all existing data.

-- Store each person's answers to the hand questions (they set how far the glove opens the fingers).
alter table public.profiles add column if not exists hand_answers jsonb;
