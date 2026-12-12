-- Run once in Supabase Dashboard -> SQL Editor if you already ran 001.
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS age integer CHECK (age IS NULL OR age BETWEEN 0 AND 130);
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS notes text;
