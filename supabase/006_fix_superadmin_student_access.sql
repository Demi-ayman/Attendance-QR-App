-- Run once in Supabase Dashboard -> SQL Editor.
-- Lets both teachers and superadmins access the student directory.
DROP POLICY IF EXISTS "teachers_manage_students" ON public.students;
CREATE POLICY "teachers_manage_students" ON public.students
  FOR ALL TO authenticated
  USING (public.is_teacher())
  WITH CHECK (public.is_teacher());
