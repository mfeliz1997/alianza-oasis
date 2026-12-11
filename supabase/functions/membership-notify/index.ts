import { createClient } from 'npm:@supabase/supabase-js@2.109.0';

const json = (status: number, body: unknown, headers: Record<string,string>) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

Deno.serve(async (req: Request) => {
  const allowed = (Deno.env.get('EH_ALLOWED_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean);
  const origin = req.headers.get('Origin');
  const headers: Record<string,string> = { 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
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
  if (authError || !user?.email_confirmed_at) return json(401, { error: 'Verifica tu correo.' }, headers);
  const mailKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('EH_NOTIFICATION_FROM');
  const adminEmail = Deno.env.get('EH_ADMIN_EMAIL');
  if (!mailKey || !from || !adminEmail) return json(503, { error: 'Solicitud guardada. Falta configurar el correo de notificaciones.' }, headers);
  try {
    const { data: jobs, error } = await supabase.rpc('eh_claim_notifications', { p_actor: user.id });
    if (error) throw error;
    let delivered = 0;
    let failed = 0;
    for (const job of jobs || []) {
      const requested = job.kind === 'membership_requested';
      const subject = requested ? 'Nueva solicitud de acceso · Entre Hermanos' : job.kind === 'membership_approved' ? 'Tu acceso fue aprobado · Entre Hermanos' : 'Actualización de tu acceso · Entre Hermanos';
      const text = requested
        ? `Nueva solicitud para ${job.church_name}.\n\nNombre: ${job.member_name}\nCorreo verificado: ${job.member_email}\nTeléfono de contacto (sin verificar por SMS): ${job.member_phone}\n\nAbre la sección Administrar de Entre Hermanos con tu cuenta de administrador para aprobar o rechazar la solicitud.`
        : `Tu acceso a ${job.church_name} está ${job.kind === 'membership_approved' ? 'aprobado' : job.kind === 'membership_rejected' ? 'rechazado' : 'suspendido'}.\n\nEntra a Entre Hermanos con tu correo verificado para consultar tu estado.`;
      let success = false;
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST', signal: AbortSignal.timeout(15000),
          headers: { 'Authorization': `Bearer ${mailKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `eh-${job.id}` },
          body: JSON.stringify({ from, to: [requested ? adminEmail : job.member_email], subject, text }),
        });
        success = response.ok;
      } catch { success = false; }
      const { error: finishError } = await supabase.rpc('eh_finish_notification', { p_id: job.id, p_lease: job.lease_token, p_success: success });
      if (finishError) throw finishError;
      if (success) delivered++; else failed++;
    }
    return json(failed ? 502 : 200, { delivered, failed }, headers);
  } catch {
    return json(500, { error: 'No se pudieron procesar las notificaciones. La solicitud sigue guardada.' }, headers);
  }
});
