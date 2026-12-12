-- Run once in Supabase Dashboard -> SQL Editor.
-- A teacher's visible login name is stored here. Passwords are never stored
-- in the database and can only be replaced/reset.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username text;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_unique
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL;
