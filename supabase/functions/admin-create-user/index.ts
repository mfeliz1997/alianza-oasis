import { createClient } from 'npm:@supabase/supabase-js@2.109.0';

const json = (status: number, body: unknown, headers: Record<string, string>) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const roles = ['member', 'viewer', 'editor']; // solo existe un administrador

// Da acceso con correo + contraseña a una persona del equipo y le asigna su rol.
// Puede ser alguien nuevo o alguien elegido de Miembros. Si esa persona ya entraba con código,
// se le pone correo a su MISMA cuenta para no perder su servicio ni sus datos.
// Solo un administrador aprobado puede llamarla. La clave de servicio nunca sale de aquí.
Deno.serve(async (req: Request) => {
  const allowed = (Deno.env.get('EH_ALLOWED_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean);
  const origin = req.headers.get('Origin');
  const headers: Record<string, string> = { 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  if (origin && !allowed.includes(origin)) return json(403, { error: 'Origen no permitido.' }, headers);
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return json(405, { error: 'Método no permitido.' }, headers);
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json(503, { error: 'Servicio no configurado.' }, headers);
  const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return json(401, { error: 'Inicia sesión.' }, headers);
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user || user.is_anonymous) return json(401, { error: 'Inicia sesión.' }, headers);

  let body: { church?: string; email?: string; password?: string; name?: string; role?: string; person?: string };
  try { body = await req.json(); } catch { return json(400, { error: 'Datos no válidos.' }, headers); }
  const church = String(body.church || '');
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const name = String(body.name || '').trim();
  const role = String(body.role || '');
  const personId = String(body.person || '');

  const { data: caller } = await supabase.from('eh_members').select('role,status').eq('church_id', church).eq('user_id', user.id).maybeSingle();
  if (caller?.role !== 'admin' || caller.status !== 'approved') return json(403, { error: 'Solo un administrador puede crear cuentas.' }, headers);
  if (name.length < 2 || name.length > 80) return json(400, { error: 'Escribe un nombre válido.' }, headers);
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: 'Escribe un correo válido.' }, headers);
  if (password.length < 8 || password.length > 72) return json(400, { error: 'La contraseña debe tener entre 8 y 72 caracteres.' }, headers);
  if (!roles.includes(role)) return json(400, { error: 'Rol no válido.' }, headers);

  let person: { id: string; user_id: string | null } | null = null;
  if (personId) {
    const { data } = await supabase.from('eh_people').select('id,user_id,status').eq('id', personId).eq('church_id', church).maybeSingle();
    if (!data || data.status === 'visitor') return json(404, { error: 'Persona no encontrada.' }, headers);
    person = data;
  }

  const createFailed = (message = '') => {
    const exists = /already|registered|exists/i.test(message);
    return json(exists ? 409 : 500, { error: exists ? 'Ese correo ya tiene una cuenta.' : 'No se pudo crear la cuenta.' }, headers);
  };
  const reviewed = { status: 'approved', role, reviewed_at: new Date().toISOString(), reviewed_by: user.id };

  let id: string;
  if (person?.user_id) {
    // Ya tiene cuenta (entró con código): se le agrega correo y contraseña a la misma.
    const { data: found } = await supabase.auth.admin.getUserById(person.user_id);
    if (!found?.user) return json(404, { error: 'Persona no encontrada.' }, headers);
    if (found.user.email) return json(409, { error: 'Esa persona ya tiene cuenta con correo. Cambia su rol en la lista.' }, headers);
    const { data: current } = await supabase.from('eh_members').select('role').eq('church_id', church).eq('user_id', person.user_id).maybeSingle();
    if (current?.role === 'admin') return json(403, { error: 'No se puede cambiar al administrador.' }, headers);
    id = person.user_id;
    const { error: updateError } = await supabase.auth.admin.updateUserById(id, { email, password, email_confirm: true });
    if (updateError) return createFailed(updateError.message);
    const { error: memberError } = await supabase.from('eh_members').upsert({ church_id: church, user_id: id, ...reviewed }, { onConflict: 'church_id,user_id' });
    if (memberError) return json(500, { error: 'No se pudo guardar a la persona. Inténtalo de nuevo.' }, headers);
  } else {
    const { data: created, error: createError } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
    if (createError || !created.user) return createFailed(createError?.message);
    id = created.user.id;
    const fail = async () => { await supabase.auth.admin.deleteUser(id); return json(500, { error: 'No se pudo guardar a la persona. Inténtalo de nuevo.' }, headers); };
    const { error: memberError } = await supabase.from('eh_members').insert({ church_id: church, user_id: id, ...reviewed });
    if (memberError) return await fail();
    const { error: profileError } = await supabase.from('eh_profiles').insert({ church_id: church, user_id: id, name });
    if (profileError) return await fail();
  }
  if (person) await supabase.from('eh_people').update({ user_id: id, email, updated_at: new Date().toISOString() }).eq('id', person.id);
  await supabase.rpc('eh_log_account', { p_church: church, p_actor: user.id, p_target: id, p_role: role });
  return json(200, { ok: true }, headers);
});
