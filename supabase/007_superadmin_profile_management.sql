-- Run once in Supabase Dashboard -> SQL Editor.
-- Lets an authenticated superadmin create/edit/disable teacher and student profile rows.
-- RLS policies do not grant table privileges by themselves.
GRANT INSERT, UPDATE, DELETE ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "superadmins_manage_profiles" ON public.profiles;
CREATE POLICY "superadmins_manage_profiles" ON public.profiles
  FOR ALL TO authenticated
  USING (public.is_superadmin())
  WITH CHECK (public.is_superadmin());
