-- ============================================================================
-- Phase 1: RLS Policies & Secure QR Scan RPC Function
-- Run this in the Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Helper function to check if the current user is an admin.
--    Uses SECURITY DEFINER to bypass RLS on `profiles` and avoid infinite recursion.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$$;

-- Restrict direct execution if desired, though authenticated users need it for RLS evaluation
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ============================================================================
-- 2. RLS Policies
-- ============================================================================

-- Ensure RLS is enabled on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;

-- -----------------
-- profiles policies
-- -----------------
-- Students can read their own profile; admins can read all profiles.
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

-- -----------------
-- sessions policies
-- -----------------
-- Authenticated users can read sessions (needed for student attendance history joins & admin views).
DROP POLICY IF EXISTS "sessions_select_authenticated" ON public.sessions;
CREATE POLICY "sessions_select_authenticated"
  ON public.sessions
  FOR SELECT
  TO authenticated
  USING (true);

-- -----------------
-- attendance policies
-- -----------------
-- Students can read only their own attendance; admins can read all attendance.
DROP POLICY IF EXISTS "attendance_select_own_or_admin" ON public.attendance;
CREATE POLICY "attendance_select_own_or_admin"
  ON public.attendance
  FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_admin());

-- Note: No INSERT/UPDATE/DELETE policies on `attendance` or `sessions` for `authenticated`.
-- Only the SECURITY DEFINER `scan_attendance` function can write attendance & sessions.

-- ============================================================================
-- 3. Secure Scan Function (RPC)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.scan_attendance(
  p_student_id uuid,
  p_qr_secret text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_student_name text;
  v_session_id uuid;
  v_today date := CURRENT_DATE;
  v_inserted_id uuid;
BEGIN
  -- 1. Verify caller is authenticated and is an admin
  IF v_caller_id IS NULL OR NOT public.is_admin() THEN
    RETURN jsonb_build_object(
      'status', 'unauthorized',
      'message', 'Only admins can scan attendance.'
    );
  END IF;

  -- 2. Validate student_id and qr_secret
  SELECT full_name
  INTO v_student_name
  FROM public.profiles
  WHERE id = p_student_id
    AND role = 'student'
    AND qr_secret = p_qr_secret;

  IF v_student_name IS NULL THEN
    RETURN jsonb_build_object(
      'status', 'invalid QR',
      'message', 'Invalid student QR code.'
    );
  END IF;

  -- 3. Get or create today's session
  INSERT INTO public.sessions (session_date, created_by)
  VALUES (v_today, v_caller_id)
  ON CONFLICT (session_date) DO NOTHING;

  SELECT id
  INTO v_session_id
  FROM public.sessions
  WHERE session_date = v_today;

  -- 4. Insert attendance if not already recorded for today's session
  INSERT INTO public.attendance (student_id, session_id, scanned_by)
  VALUES (p_student_id, v_session_id, v_caller_id)
  ON CONFLICT (student_id, session_id) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NULL THEN
    RETURN jsonb_build_object(
      'status', 'already recorded',
      'message', 'Attendance already recorded for today.',
      'student_name', v_student_name,
      'session_date', v_today
    );
  END IF;

  RETURN jsonb_build_object(
    'status', 'recorded',
    'message', 'Attendance recorded successfully.',
    'student_name', v_student_name,
    'session_date', v_today
  );
END;
$$;

REVOKE ALL ON FUNCTION public.scan_attendance(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scan_attendance(uuid, text) TO authenticated;
