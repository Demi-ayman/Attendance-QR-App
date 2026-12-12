-- Role and optional student-login foundation.
-- Run once in Supabase Dashboard -> SQL Editor.

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check CHECK (role IN ('superadmin', 'teacher', 'student'));
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- Student accounts are optional: students without one still use QR/manual attendance.
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS login_id text UNIQUE;

-- Make yourself the first superadmin. Replace the UUID with your Auth user UUID.
-- UPDATE public.profiles SET role = 'superadmin' WHERE id = 'YOUR-AUTH-USER-UUID';

CREATE OR REPLACE FUNCTION public.is_teacher()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role IN ('teacher', 'superadmin') AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'superadmin' AND is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_superadmin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_superadmin() TO authenticated;

DROP POLICY IF EXISTS "teachers_manage_students" ON public.students;
CREATE POLICY "teachers_manage_students" ON public.students
  FOR ALL TO authenticated
  USING (public.is_teacher())
  WITH CHECK (public.is_teacher());

DROP POLICY IF EXISTS "students_read_own_record" ON public.students;
CREATE POLICY "students_read_own_record" ON public.students
  FOR SELECT TO authenticated USING (auth_user_id = auth.uid());

DROP POLICY IF EXISTS "students_read_own_attendance" ON public.attendance;
CREATE POLICY "students_read_own_attendance" ON public.attendance
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.students s WHERE s.id = attendance.student_id AND s.auth_user_id = auth.uid()));

DROP POLICY IF EXISTS "students_read_own_event" ON public.events;
CREATE POLICY "students_read_own_event" ON public.events
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.attendance a
    JOIN public.students s ON s.id = a.student_id
    WHERE a.event_id = events.id AND s.auth_user_id = auth.uid()
  ));
