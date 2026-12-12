-- Run once in Supabase Dashboard -> SQL Editor.
-- Lets a teacher mark a student present without scanning the student's QR code.
CREATE OR REPLACE FUNCTION public.mark_student_attendance(
  p_event_id uuid,
  p_student_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_name text;
  v_event_status public.event_status;
  v_attendance_id uuid;
BEGIN
  IF NOT public.is_teacher() THEN
    RETURN jsonb_build_object('status', 'unauthorized', 'message', 'Only teachers can mark attendance.');
  END IF;

  SELECT status INTO v_event_status FROM public.events WHERE id = p_event_id;
  IF v_event_status IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_event', 'message', 'Event not found.');
  END IF;
  IF v_event_status <> 'open' THEN
    RETURN jsonb_build_object('status', 'event_not_open', 'message', 'Open the event before marking attendance.');
  END IF;

  SELECT full_name INTO v_student_name FROM public.students
  WHERE id = p_student_id AND is_active = true;
  IF v_student_name IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid_student', 'message', 'Student not found or inactive.');
  END IF;

  INSERT INTO public.attendance (event_id, student_id, scanned_by)
  VALUES (p_event_id, p_student_id, auth.uid())
  ON CONFLICT (event_id, student_id) DO NOTHING
  RETURNING id INTO v_attendance_id;

  IF v_attendance_id IS NULL THEN
    RETURN jsonb_build_object('status', 'already_recorded', 'message', 'Attendance was already recorded for this event.', 'student_name', v_student_name);
  END IF;

  RETURN jsonb_build_object('status', 'recorded', 'message', 'Attendance recorded successfully.', 'student_name', v_student_name, 'checked_in_at', now());
END;
$$;

REVOKE ALL ON FUNCTION public.mark_student_attendance(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_student_attendance(uuid, uuid) TO authenticated;
