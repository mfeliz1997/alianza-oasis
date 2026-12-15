export type Profile = {
  id: string; name: string; category: string; title: string; description: string;
  zone: string; phone: string; offering: boolean; availability: string; demo?: boolean;
  phoneIsWhatsApp?: boolean; whatsappDifferent?: boolean; whatsappNumber?: string; photoUrl?: string; photos?: string[]; userId?: string; languages?: Lang[]; lang?: Lang; titleAlt?: string; descriptionAlt?: string;
};
export type Store = { version: 1; profiles: Profile[]; favorites: Record<string, string[]>; sessionId: string | null };
export const STORAGE_KEY = 'entre-hermanos-v1';
export const DEFAULT_PHONE = '6460000000';
export const SESSION_KEY = 'entre-hermanos-session';
export type Lang = 'es' | 'en';
export const languageNames: Record<Lang, string> = { es: 'Español', en: 'English' };
export const langsOf = (p: { languages?: Lang[] }): Lang[] => (p.languages && p.languages.length ? p.languages : ['es']);

export const serviceAreas = ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island', 'Yonkers', 'Mount Vernon', 'New Rochelle', 'White Plains', 'Westchester', 'New Jersey', 'Vermont'];
// Local ten-digit numbers use the demo community's US/Canada country code.
export const phoneDigits = (s: string) => { const n = s.replace(/\D/g, ''); if (n === DEFAULT_PHONE) return n; return !s.trim().startsWith('+') && n.length === 10 ? `1${n}` : n; };
// Sin "+" es un número de EE. UU. y debe estar completo; si no, queda sin "+" y no pasa la validación.
const complete = (s: string) => s.trim().startsWith('+') || /^1\d{10}$/.test(phoneDigits(s));
export const normalizePhone = (s: string) => { const n = phoneDigits(s); return n === DEFAULT_PHONE ? DEFAULT_PHONE : !n ? '' : complete(s) ? `+${n}` : n; };
/**
 * Teléfono como se usa aquí: xxx-xxx-xxxx, sin +1. Sirve mientras se escribe y para mostrarlo.
 * Los de otro país (empiezan con + y no son +1) se dejan como están.
 */
export const formatPhone = (value: string | null | undefined) => {
  const raw = (value || '').trim();
  if (raw.startsWith('+') && !raw.startsWith('+1')) return raw;
  // Ningún código de área de EE. UU. empieza con 1: ese primer dígito es el del país.
  const digits = raw.replace(/\D/g, '').replace(/^1/, '');
  if (digits.length > 10) return raw;
  return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)].filter(Boolean).join('-');
};
export type GateSession = { name: string; phone: string };
export function parseGateSession(raw: string | null): GateSession | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as GateSession;
    if (typeof d?.name === 'string' && d.name.trim().length >= 2 && typeof d?.phone === 'string' && d.phone.trim()) return { name: d.name.trim(), phone: d.phone.trim() };
  } catch { /* ignore */ }
  return null;
}
export function whatsappPhone(p: Profile) {
  if (p.whatsappDifferent) return phoneDigits(p.whatsappNumber || '');
  return p.phoneIsWhatsApp ? phoneDigits(p.phone) : '';
}
export function validateContact(p: Pick<Profile, 'phone' | 'phoneIsWhatsApp' | 'whatsappDifferent' | 'whatsappNumber'>, required = false): Record<string, string> {
  const errors: Record<string, string> = {};
  const valid = (s: string) => s.trim() === DEFAULT_PHONE || /^\+?[\d\s()-]+$/.test(s.trim()) && /^[1-9]\d{7,14}$/.test(phoneDigits(s)) && complete(s);
  if (required && !p.phone.trim()) errors.phone = 'Agrega tu teléfono de contacto.';
  else if (p.phone.trim() && !valid(p.phone)) errors.phone = 'Escribe un número válido. Para otro país incluye + y su código.';
  if (p.phoneIsWhatsApp && !p.phone.trim()) errors.phone = 'Agrega el número que usas para WhatsApp.';
  if (p.phoneIsWhatsApp && p.whatsappDifferent) errors.whatsappNumber = 'Elige el mismo teléfono o un WhatsApp diferente.';
  if (p.whatsappDifferent && (!p.whatsappNumber?.trim() || !valid(p.whatsappNumber))) errors.whatsappNumber = 'Agrega un número de WhatsApp válido con su código de país.';
  return errors;
}
export const categories = ['Electricidad', 'Plomería', 'Limpieza', 'Construcción', 'Mecánica', 'Costura', 'Clases particulares', 'Cocina'];
export const emptyStore = (): Store => ({ version: 1, profiles: [], favorites: {}, sessionId: null });
export const normalize = (s: string) => s.trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const initials = (s: string) => s.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('');

export function validateProfile(p: Profile): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!p.name.trim() || p.name.trim().length > 80) errors.name = 'Escribe tu nombre (máximo 80 caracteres).';
  Object.assign(errors, validateContact(p));
  if (!p.offering) return errors;
  if (!p.category.trim() || p.category.trim().length > 50 || normalize(p.category) === 'otros') errors.category = 'Escribe el nombre de tu oficio, por ejemplo, Jardinería.';
  if (p.title.trim().length < 5 || p.title.trim().length > 100) errors.title = 'Agrega un título de 5 a 100 caracteres.';
  if (p.description.trim().length < 20 || p.description.trim().length > 600) errors.description = 'Describe tu servicio en 20 a 600 caracteres.';
  if (!langsOf(p).length) errors.languages = 'Elige al menos un idioma.';
  if (!p.zone.trim() || p.zone.trim().length > 300) errors.zone = 'Elige al menos una zona donde trabajas.';
  return errors;
}

export function filterProfiles(profiles: Profile[], query: string, category: string, zone: string, label: (s: string) => string = s => s, language: Lang | '' = '') {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return profiles.filter(p => p.offering && (!category || normalize(p.category) === normalize(category)) && (!zone || p.zone.split(',').some(z => z.trim() === zone)) && (!language || langsOf(p).includes(language)) && terms.every(t => normalize(`${p.name} ${p.category} ${label(p.category)} ${p.title} ${p.description} ${p.titleAlt || ''} ${p.descriptionAlt || ''} ${p.zone} ${p.demo ? `${label(p.title)} ${label(p.description)}` : ''}`).includes(t)));
}

export type SortOrder = 'mixed' | 'name' | 'name-desc' | 'category';
export function orderProfiles(profiles: Profile[], order: SortOrder, seed: number, locale = 'es', label: (s: string) => string = s => s): Profile[] {
  const rank = (id: string) => {
    let hash = seed >>> 0;
    for (const c of id) { hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0; }
    hash ^= hash >>> 16; hash = Math.imul(hash, 0x85ebca6b); hash ^= hash >>> 13; hash = Math.imul(hash, 0xc2b2ae35); return (hash ^ (hash >>> 16)) >>> 0;
  };
  return [...profiles].sort((a, b) => {
    if (order === 'name') return a.name.localeCompare(b.name, locale);
    if (order === 'name-desc') return b.name.localeCompare(a.name, locale);
    if (order === 'category') return label(a.category).localeCompare(label(b.category), locale) || a.name.localeCompare(b.name, locale);
    return rank(a.id) - rank(b.id) || a.id.localeCompare(b.id);
  });
}

export function parseStore(raw: string | null): Store {
  if (!raw) return emptyStore();
  const d = JSON.parse(raw);
  if (d?.version !== 1 || !Array.isArray(d.profiles) || !d.favorites || typeof d.favorites !== 'object' || Array.isArray(d.favorites)) throw new Error('Datos locales no válidos');
  const valid = (p: unknown): p is Profile => !!p && typeof p === 'object' && ['id', 'name', 'category', 'title', 'description', 'zone', 'phone', 'availability'].every(k => typeof (p as Record<string, unknown>)[k] === 'string') && typeof (p as Profile).offering === 'boolean';
  if (!d.profiles.every(valid)) throw new Error('Perfil local no válido');
  const favorites: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(d.favorites)) if (Array.isArray(value)) favorites[key] = value.filter((id): id is string => typeof id === 'string');
  return { version: 1, profiles: d.profiles.map((p: Profile) => ({ ...p, demo: false, phoneIsWhatsApp: typeof p.phoneIsWhatsApp === 'boolean' ? p.phoneIsWhatsApp : !!p.phone, whatsappDifferent: p.whatsappDifferent === true, whatsappNumber: typeof p.whatsappNumber === 'string' ? p.whatsappNumber : '' })), favorites, sessionId: typeof d.sessionId === 'string' && d.profiles.some((p: Profile) => p.id === d.sessionId) ? d.sessionId : null };
}
