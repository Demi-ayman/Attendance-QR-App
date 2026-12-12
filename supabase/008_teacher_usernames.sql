-- Run once in Supabase Dashboard -> SQL Editor.
-- Username is a unique login name. contact_email is optional contact information,
-- not the internal authentication identifier.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS contact_email text;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_teacher_username_unique
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL;
