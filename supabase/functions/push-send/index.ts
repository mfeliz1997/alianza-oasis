import { createClient } from 'npm:@supabase/supabase-js@2.109.0';
import webpush from 'npm:web-push@3.6.7';

const json = (status: number, body: unknown, headers: Record<string, string>) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const TZ = 'America/New_York';
const SITE = Deno.env.get('SITE_URL') || 'https://www.alianzaoasis.com';

// Servicios (hora de Nueva York). Se avisa REMIND_MIN minutos antes.
const REMIND_MIN = 60;
const services = [
  { id: 'sunday-first', day: 0, hour: 9, minute: 45, es: 'Servicio dominical · 9:45 AM', en: 'Sunday service · 9:45 AM', live: true },
  { id: 'sunday-second', day: 0, hour: 12, minute: 0, es: 'Servicio dominical en inglés · 12:00 PM', en: 'Sunday English service · 12:00 PM', live: true },
  { id: 'friday', day: 5, hour: 20, minute: 0, es: 'Servicio de viernes · 8:00 PM', en: 'Friday service · 8:00 PM', live: false },
];
type Sub = { endpoint: string; p256dh: string; auth: string; locale: string };
type Msg = { title: string; body: string; url: string };

function nyNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).map(x => [x.type, x.value]));
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  return { day, minutes: (Number(p.hour) % 24) * 60 + Number(p.minute), date: `${p.year}-${p.month}-${p.day}` };
}

Deno.serve(async (req: Request) => {
  const allowed = (Deno.env.get('EH_ALLOWED_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean);
  const origin = req.headers.get('Origin');
  const headers: Record<string, string> = { 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-push-secret', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  if (origin && !allowed.includes(origin)) return json(403, { error: 'Origen no permitido.' }, headers);
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return json(405, { error: 'Método no permitido.' }, headers);

  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY');
  const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!url || !key || !vapidPublic || !vapidPrivate) return json(503, { error: 'Servicio no configurado.' }, headers);
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@alianzaoasis.com', vapidPublic, vapidPrivate);

  let body: { mode?: string; post_id?: string };
  try { body = await req.json(); } catch { return json(400, { error: 'Datos no válidos.' }, headers); }

  const send = async (subs: Sub[], build: (locale: string) => Msg) => {
    let sent = 0;
    await Promise.all(subs.map(async s => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(build(s.locale)), { TTL: 3600 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await supabase.from('eh_push_subscriptions').delete().eq('endpoint', s.endpoint);
      }
    }));
    return sent;
  };
  const claim = async (kind: string, ref: string) => {
    const { error } = await supabase.from('eh_push_log').insert({ kind, ref });
    return !error; // si ya existía (clave duplicada) no se envía de nuevo
  };
  const subscribers = async (church?: string) => {
    let q = supabase.from('eh_push_subscriptions').select('endpoint,p256dh,auth,locale');
    if (church) q = q.eq('church_id', church);
    const { data } = await q;
    return (data || []) as Sub[];
  };

  // 1) Recordatorio de servicios: lo llama el cron (cada 10 min) con el secreto compartido.
  if (body.mode === 'reminders') {
    const secret = Deno.env.get('PUSH_CRON_SECRET');
    if (!secret || req.headers.get('x-push-secret') !== secret) return json(401, { error: 'No autorizado.' }, headers);
    const now = nyNow();
    const due = services.filter(s => s.day === now.day && now.minutes >= s.hour * 60 + s.minute - REMIND_MIN && now.minutes < s.hour * 60 + s.minute);
    let sent = 0;
    for (const s of due) {
      if (!(await claim('service', `${s.id}:${now.date}`))) continue;
      sent += await send(await subscribers(), l => l === 'en'
        ? { title: `Today: ${s.en}`, body: s.live ? 'We meet at 141 Audubon Ave, or join us live on YouTube.' : 'We meet at 141 Audubon Ave. We look forward to seeing you!', url: SITE }
        : { title: `Hoy: ${s.es}`, body: s.live ? 'Te esperamos en 141 Audubon Ave, o acompáñanos en vivo por YouTube.' : 'Te esperamos en 141 Audubon Ave. ¡Dios te bendiga!', url: SITE });
    }
    return json(200, { ok: true, services: due.map(s => s.id), sent }, headers);
  }

  // 2) Aviso de nueva publicación: lo llama el panel /admin al crear un evento o anuncio.
  if (body.post_id) {
    const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return json(401, { error: 'Inicia sesión.' }, headers);
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user || user.is_anonymous) return json(401, { error: 'Inicia sesión.' }, headers);
    const { data: post } = await supabase.from('eh_posts').select('id,church_id,kind,slug,title,starts_at,visibility,published,title_en,starts_at_en').eq('id', body.post_id).maybeSingle();
    if (!post) return json(404, { error: 'No se encontró la publicación.' }, headers);
    const { data: caller } = await supabase.from('eh_members').select('role,status').eq('church_id', post.church_id).eq('user_id', user.id).maybeSingle();
    if (!caller || caller.status !== 'approved' || !['admin', 'editor'].includes(caller.role)) return json(403, { error: 'No tienes permiso.' }, headers);
    if (!post.published || post.visibility !== 'public') return json(200, { ok: true, sent: 0, skipped: 'not-public' }, headers);
    const startFor = (l: string): string | null => (l === 'en' && post.starts_at_en) || post.starts_at;
    const past = (iso: string | null) => !!iso && new Date(iso).getTime() <= Date.now();
    if (past(startFor('es')) && past(startFor('en'))) return json(200, { ok: true, sent: 0, skipped: 'past' }, headers);
    if (!(await claim('post', post.id))) return json(200, { ok: true, sent: 0, skipped: 'already-sent' }, headers);
    // 11:59 PM significa "sin hora": solo se dice el día.
    const timed = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)) !== '23:59';
    const when = (l: string) => startFor(l) ? new Date(startFor(l)!).toLocaleString(l === 'en' ? 'en-US' : 'es-US', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', ...(timed(startFor(l)!) ? { hour: 'numeric', minute: '2-digit' } : {}) }) : '';
    // No se avisa en un idioma cuya hora ya pasó.
    const audience = (await subscribers(post.church_id)).filter(s => !past(startFor(s.locale)) && (s.locale !== 'en' || !!post.title_en));
    const sent = await send(audience, l => ({
      title: (post.kind === 'event' ? (l === 'en' ? 'New event: ' : 'Nuevo evento: ') : (l === 'en' ? 'Announcement: ' : 'Anuncio: ')) + ((l === 'en' && post.title_en) || post.title),
      body: startFor(l) ? when(l) : (l === 'en' ? 'Tap to learn more.' : 'Toca para ver más.'),
      url: `${SITE}/eventos/${post.slug}`,
    }));
    return json(200, { ok: true, sent }, headers);
  }
  return json(400, { error: 'Datos no válidos.' }, headers);
});
