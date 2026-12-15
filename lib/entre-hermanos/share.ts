import { supabase, churchId } from './supabase';
import { normalizePhone, phoneDigits, validateContact, type Lang } from './directory';

export type ShareKind = 'help_offer' | 'help_need' | 'gift';
export type Share = {
  id: string; kind: ShareKind; userId: string; name: string; title: string; description: string; zone: string;
  phone: string; phoneIsWhatsApp: boolean; whatsappNumber: string; photos: string[]; status: 'open' | 'done'; hidden: boolean; createdAt: string;
  lang: Lang; titleAlt: string; descriptionAlt: string;
};
export type ShareRow = {
  id: string; kind: ShareKind; user_id: string; name: string; title: string; description: string; zone: string;
  phone: string; phone_is_whatsapp: boolean; whatsapp_number: string | null; photos: string[] | null; status: 'open' | 'done'; hidden: boolean; created_at: string;
  lang: Lang | null; title_alt: string | null; description_alt: string | null;
};
export const fromShare = (r: ShareRow): Share => ({ id: r.id, kind: r.kind, userId: r.user_id, name: r.name, title: r.title, description: r.description, zone: r.zone, phone: r.phone, phoneIsWhatsApp: r.phone_is_whatsapp, whatsappNumber: r.whatsapp_number || '', photos: r.photos || [], status: r.status, hidden: r.hidden, createdAt: r.created_at, lang: r.lang === 'en' ? 'en' : 'es', titleAlt: r.title_alt || '', descriptionAlt: r.description_alt || '' });

export const isUuid = (s: string | null | undefined): s is string => !!s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export function validateShare(s: Pick<Share, 'title' | 'description' | 'zone' | 'phone' | 'phoneIsWhatsApp' | 'whatsappNumber'> & { name: string }): Record<string, string> {
  const e: Record<string, string> = {};
  if (s.name.trim().length < 2 || s.name.trim().length > 80) e.name = 'Escribe tu nombre (máximo 80 caracteres).';
  if (s.title.trim().length < 4 || s.title.trim().length > 100) e.title = 'Escribe de 4 a 100 letras.';
  if (s.description.trim().length < 10 || s.description.trim().length > 500) e.description = 'Cuéntanos un poco más (de 10 a 500 letras).';
  if (!s.zone.trim()) e.zone = 'Elige al menos una zona.';
  Object.assign(e, validateContact({ phone: s.phone, phoneIsWhatsApp: s.phoneIsWhatsApp, whatsappDifferent: !s.phoneIsWhatsApp && !!s.whatsappNumber, whatsappNumber: s.whatsappNumber }, true));
  if (!/^\+[1-9]\d{7,14}$/.test(normalizePhone(s.phone))) e.phone = 'Agrega un teléfono real para publicar.';
  return e;
}

/** Número al que se escribe por WhatsApp (o vacío si la persona no usa). */
export const shareWhatsapp = (s: Pick<Share, 'phone' | 'phoneIsWhatsApp' | 'whatsappNumber'>) => s.phoneIsWhatsApp ? phoneDigits(s.phone) : s.whatsappNumber ? phoneDigits(s.whatsappNumber) : '';

/** Enlace directo a una publicación. Usa la misma dirección que la persona tiene abierta (español o inglés). */
export function itemLink(view: string, id: string) {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set('v', view);
  url.searchParams.set('id', id);
  return url.toString();
}

/** Compartir: el menú del teléfono si existe; si no, copia el enlace. Solo entra quien ya tiene permiso. */
export async function shareLink(view: string, id: string, title: string): Promise<'shared' | 'copied' | 'failed'> {
  const url = itemLink(view, id);
  try {
    if (navigator.share) { await navigator.share({ title, url }); return 'shared'; }
    await navigator.clipboard.writeText(url); return 'copied';
  } catch (e) { return e instanceof DOMException && e.name === 'AbortError' ? 'shared' : 'failed'; }
}

/** Guarda (o cierra) una publicación propia. Todo se valida de nuevo en el servidor. */
export async function saveShare(s: Share) {
  if (!supabase) throw new Error('Sin conexión.');
  const { error } = await supabase.rpc('eh_save_share', { p_church: churchId, p_share: { id: s.id || null, kind: s.kind, name: s.name, title: s.title, description: s.description, lang: s.lang, titleAlt: s.titleAlt, descriptionAlt: s.descriptionAlt, zone: s.zone, phone: s.phone, phoneIsWhatsApp: s.phoneIsWhatsApp, whatsappNumber: s.whatsappNumber, photos: s.photos, status: s.status } });
  if (error) throw new Error(error.message);
}
