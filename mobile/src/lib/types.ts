export type Student = { id: string; full_name: string; student_code: string | null; phone: string | null; address: string | null; age: number | null; notes: string | null; is_active: boolean; created_at: string };
export type AttendanceRecord = { id: string; checked_in_at: string; events: { title: string; event_date: string; event_type: string }[] };
