-- ============================================================================
-- Attendance App: initial schema, security rules, and QR scan function
-- Run this entire file once in Supabase Dashboard -> SQL Editor.
--
-- Teachers sign in with Supabase Auth. Students are managed records, so they
-- do not need app accounts. An event is a weekly meeting, trip, or gathering.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE public.event_type AS ENUM ('weekly_meeting', 'appointment', 'trip', 'special');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.event_status AS ENUM ('scheduled', 'open', 'closed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- One row for each signed-in teacher. Create the auth user first, then add
-- that user's auth UUID to this table.
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) > 0),
  role text NOT NULL DEFAULT 'teacher' CHECK (role = 'teacher'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (char_length(trim(full_name)) > 0),
  student_code text UNIQUE,
  phone text,
  address text,
  age integer CHECK (age IS NULL OR age BETWEEN 0 AND 130),
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The token is the complete QR payload. It is separate from students so a
-- normal student-list query cannot expose QR codes.
CREATE TABLE IF NOT EXISTS public.student_qr_tokens (
  student_id uuid PRIMARY KEY REFERENCES public.students(id) ON DELETE CASCADE,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  rotated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) > 0),
  event_type public.event_type NOT NULL DEFAULT 'weekly_meeting',
  event_date date NOT NULL,
  starts_at timestamptz,
  status public.event_status NOT NULL DEFAULT 'scheduled',
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  checked_in_at timestamptz NOT NULL DEFAULT now(),
  scanned_by uuid NOT NULL REFERENCES public.profiles(id),
  UNIQUE (event_id, student_id)
);

CREATE INDEX IF NOT EXISTS attendance_student_checked_in_at_idx
  ON public.attendance (student_id, checked_in_at DESC);
CREATE INDEX IF NOT EXISTS attendance_event_checked_in_at_idx
  ON public.attendance (event_id, checked_in_at);
CREATE INDEX IF NOT EXISTS events_event_date_idx ON public.events (event_date DESC);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS students_set_updated_at ON public.students;
CREATE TRIGGER students_set_updated_at BEFORE UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS events_set_updated_at ON public.events;
CREATE TRIGGER events_set_updated_at BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.create_student_qr_token()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.student_qr_tokens (student_id) VALUES (NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS students_create_qr_token ON public.students;
CREATE TRIGGER students_create_qr_token AFTER INSERT ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.create_student_qr_token();

CREATE OR REPLACE FUNCTION public.is_teacher()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'teacher');
$$;

REVOKE ALL ON FUNCTION public.is_teacher() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_teacher() TO authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_qr_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;

-- RLS policies decide which rows a signed-in user may use. These grants allow
-- the authenticated database role to reach the tables in the first place.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.students TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO authenticated;
GRANT SELECT ON public.attendance TO authenticated;

DROP POLICY IF EXISTS "teachers_read_own_profile" ON public.profiles;
CREATE POLICY "teachers_read_own_profile" ON public.profiles
  FOR SELECT TO authenticated USING (id = auth.uid());
DROP POLICY IF EXISTS "teachers_manage_students" ON public.students;
CREATE POLICY "teachers_manage_students" ON public.students
  FOR ALL TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());
-- QR tokens deliberately have no direct client-access policy.
DROP POLICY IF EXISTS "teachers_manage_events" ON public.events;
CREATE POLICY "teachers_manage_events" ON public.events
  FOR ALL TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());
DROP POLICY IF EXISTS "teachers_read_attendance" ON public.attendance;
CREATE POLICY "teachers_read_attendance" ON public.attendance
  FOR SELECT TO authenticated USING (public.is_teacher());

-- Call this after creating a student to render or print their QR code.
CREATE OR REPLACE FUNCTION public.get_student_qr_token(p_student_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_token uuid;
BEGIN
  IF NOT public.is_teacher() THEN
    RAISE EXCEPTION 'Only teachers can access QR codes.' USING ERRCODE = '42501';
  END IF;
  SELECT token INTO v_token FROM public.student_qr_tokens WHERE student_id = p_student_id;
  IF v_token IS NULL THEN RAISE EXCEPTION 'Student QR code not found.' USING ERRCODE = 'P0002'; END IF;
  RETURN v_token;
END;
$$;

-- The mobile app calls this after reading a QR. Direct attendance inserts are
-- never allowed from the client.
CREATE OR REPLACE FUNCTION public.scan_attendance(p_event_id uuid, p_qr_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student_id uuid;
  v_student_name text;
  v_event_status public.event_status;
  v_attendance_id uuid;
BEGIN
  IF NOT public.is_teacher() THEN
    RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Only teachers can scan attendance.');
  END IF;
  SELECT status INTO v_event_status FROM public.events WHERE id = p_event_id;
  IF v_event_status IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_event', 'message', 'Event not found.');
  END IF;
  IF v_event_status <> 'open' THEN
    RETURN jsonb_build_object('status', 'event_not_open', 'message', 'Open the event before scanning students.');
  END IF;
  SELECT s.id, s.full_name INTO v_student_id, v_student_name
  FROM public.student_qr_tokens q JOIN public.students s ON s.id = q.student_id
  WHERE q.token = p_qr_token AND s.is_active = true;
  IF v_student_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_qr', 'message', 'Invalid or inactive student QR code.');
  END IF;
  INSERT INTO public.attendance (event_id, student_id, scanned_by)
  VALUES (p_event_id, v_student_id, auth.uid())
  ON CONFLICT (event_id, student_id) DO NOTHING
  RETURNING id INTO v_attendance_id;
  IF v_attendance_id IS NULL THEN
    RETURN jsonb_build_object('status', 'already_recorded', 'message', 'Attendance was already recorded for this event.', 'student_name', v_student_name);
  END IF;
  RETURN jsonb_build_object('status', 'recorded', 'message', 'Attendance recorded successfully.', 'student_name', v_student_name, 'checked_in_at', now());
END;
$$;

REVOKE ALL ON FUNCTION public.get_student_qr_token(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.scan_attendance(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_qr_token(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.scan_attendance(uuid, uuid) TO authenticated;

-- Mark a student present manually when they do not have their QR card/phone.
CREATE OR REPLACE FUNCTION public.mark_student_attendance(p_event_id uuid, p_student_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_student_name text; v_event_status public.event_status; v_attendance_id uuid;
BEGIN
  IF NOT public.is_teacher() THEN RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Only teachers can mark attendance.'); END IF;
  SELECT status INTO v_event_status FROM public.events WHERE id = p_event_id;
  IF v_event_status IS NULL THEN RETURN jsonb_build_object('status', 'invalid_event', 'message', 'Event not found.'); END IF;
  IF v_event_status <> 'open' THEN RETURN jsonb_build_object('status', 'event_not_open', 'message', 'Open the event before marking attendance.'); END IF;
  SELECT full_name INTO v_student_name FROM public.students WHERE id = p_student_id AND is_active = true;
  IF v_student_name IS NULL THEN RETURN jsonb_build_object('status', 'invalid_student', 'message', 'Student not found or inactive.'); END IF;
  INSERT INTO public.attendance (event_id, student_id, scanned_by) VALUES (p_event_id, p_student_id, auth.uid()) ON CONFLICT (event_id, student_id) DO NOTHING RETURNING id INTO v_attendance_id;
  IF v_attendance_id IS NULL THEN RETURN jsonb_build_object('status', 'already_recorded', 'message', 'Attendance was already recorded for this event.', 'student_name', v_student_name); END IF;
  RETURN jsonb_build_object('status', 'recorded', 'message', 'Attendance recorded successfully.', 'student_name', v_student_name, 'checked_in_at', now());
END;
$$;
REVOKE ALL ON FUNCTION public.mark_student_attendance(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_student_attendance(uuid, uuid) TO authenticated;

-- After creating your first Supabase Auth user, run this once with that user's UUID:
-- INSERT INTO public.profiles (id, full_name) VALUES ('AUTH-USER-UUID-HERE', 'Your name');
