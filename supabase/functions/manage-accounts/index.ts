import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const generatedPassword = () => crypto.randomUUID().replaceAll('-', '').slice(0, 10);

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const authHeader = request.headers.get('Authorization');
  if (!authHeader) return response({ error: 'Missing authorization.' }, 401);

  const url = Deno.env.get('SUPABASE_URL')!;
  const publishableKeys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}') as Record<string, string>;
  const publishableKey = publishableKeys.default || Deno.env.get('SUPABASE_ANON_KEY');
  const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}') as Record<string, string>;
  const functionKey = Deno.env.get('FUNCTION_SERVICE_ROLE_KEY');
  const legacyKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const serviceKey = functionKey || secretKeys.default || legacyKey;
  if (!serviceKey) return response({ error: 'Server configuration is missing its Supabase secret key.' }, 500);
  const token = authHeader.replace('Bearer ', '');
  if (!publishableKey) return response({ error: 'Server configuration is missing its publishable key.' }, 500);
  const callerClient = createClient(url, publishableKey, { global: { headers: { Authorization: authHeader } }, auth: { autoRefreshToken: false, persistSession: false } });
  const { data: { user } } = await callerClient.auth.getUser(token);
  if (!user) return response({ error: 'Unauthorized.' }, 401);
  const { data: isSuperadmin, error: roleError } = await callerClient.rpc('is_superadmin');
  if (roleError) return response({ error: `Could not verify superadmin access: ${roleError.message}` }, 500);
  if (!isSuperadmin) return response({ error: `Superadmin access required. Signed-in user: ${user.id}` }, 403);
  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

  const body = await request.json();
  if (body.action === 'create_teacher') {
    const username = String(body.username || body.fullName || '').trim();
    const email = `${encodeURIComponent(username).toLowerCase()}@teachers.attendance.local`;
    const password = body.password || generatedPassword();
    if (!body.fullName) return response({ error: 'Teacher name is required.' }, 400);
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { username } });
    if (error || !data.user) return response({ error: error?.message || 'Could not create teacher.' }, 400);
    const { error: profileError } = await callerClient.from('profiles').insert({ id: data.user.id, full_name: body.fullName, username, role: 'teacher', phone: body.phone || null, notes: body.notes || null });
    if (profileError) { await admin.auth.admin.deleteUser(data.user.id); return response({ error: profileError.message }, 400); }
    return response({ userId: data.user.id, username, password });
  }

  if (body.action === 'create_student_access') {
    const studentId = String(body.studentId || '');
    const loginId = String(body.loginId || '').trim().toUpperCase();
    const password = generatedPassword();
    if (!studentId || !loginId) return response({ error: 'Student ID and login ID are required.' }, 400);
    const { data: student } = await admin.from('students').select('full_name').eq('id', studentId).single();
    if (!student) return response({ error: 'Student not found.' }, 404);
    const { data, error } = await admin.auth.admin.createUser({ email: `${loginId.toLowerCase()}@students.attendance.local`, password, email_confirm: true, user_metadata: { login_id: loginId } });
    if (error || !data.user) return response({ error: error?.message || 'Could not create student access.' }, 400);
    const { error: profileError } = await callerClient.from('profiles').insert({ id: data.user.id, full_name: student.full_name, role: 'student' });
    if (profileError) { await admin.auth.admin.deleteUser(data.user.id); return response({ error: profileError.message }, 400); }
    const { error: studentError } = await callerClient.from('students').update({ auth_user_id: data.user.id, login_id: loginId }).eq('id', studentId);
    if (studentError) return response({ error: studentError.message }, 400);
    return response({ loginId, password });
  }

  if (body.action === 'set_active') {
    const { error } = await callerClient.from('profiles').update({ is_active: Boolean(body.isActive) }).eq('id', body.userId).in('role', ['teacher', 'student']);
    return error ? response({ error: error.message }, 400) : response({ ok: true });
  }
  if (body.action === 'update_teacher') {
    const username = String(body.username || '').trim();
    const update: Record<string, string | null> = { full_name: body.fullName, phone: body.phone || null, notes: body.notes || null };
    if (username) update.username = username;
    const { error: profileError } = await callerClient.from('profiles').update(update).eq('id', body.userId).eq('role', 'teacher');
    if (profileError) return response({ error: profileError.message }, 400);
    if (username) {
      const { error } = await admin.auth.admin.updateUserById(body.userId, { email: `${encodeURIComponent(username).toLowerCase()}@teachers.attendance.local`, email_confirm: true });
      if (error) return response({ error: error.message }, 400);
    }
    if (body.password) {
      const { error } = await admin.auth.admin.updateUserById(body.userId, { password: body.password });
      if (error) return response({ error: error.message }, 400);
    }
    return response({ ok: true });
  }
  if (body.action === 'generate_teacher_password') {
    const userId = String(body.userId || '');
    if (!userId) return response({ error: 'Teacher account is required.' }, 400);
    const password = generatedPassword();
    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    if (error) return response({ error: error.message }, 400);
    return response({ password });
  }
  return response({ error: 'Unknown action.' }, 400);
});
