-- Run once in Supabase Dashboard -> SQL Editor if you already ran 001.
ALTER TYPE public.event_type ADD VALUE IF NOT EXISTS 'appointment';
