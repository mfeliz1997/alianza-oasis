// Eventos y anuncios: versión por idioma y vencimiento por hora.

export type PublicPost = {
  id: string; kind: "announcement" | "event"; slug: string; title: string; description: string; photos: string[];
  starts_at: string | null; location: string | null; visibility: "public" | "members" | "link"; rsvp_enabled: boolean;
  title_en?: string | null; description_en?: string | null; photos_en?: string[] | null; starts_at_en?: string | null; location_en?: string | null;
};

/** En inglés solo aparece lo que tiene título en inglés. */
export const inLanguage = (p: PublicPost, locale: string) => locale !== "en" || !!p.title_en;

/**
 * En inglés muestra lo escrito en inglés: descripción y fotos vacías no se rellenan con el español.
 * Día, hora y lugar no dependen del idioma, así que vacíos son los mismos.
 */
export function localizePost<T extends PublicPost>(p: T, locale: string): T {
  if (locale !== "en") return p;
  return {
    ...p,
    title: p.title_en || p.title,
    description: p.description_en || "",
    photos: p.photos_en || [],
    starts_at: p.starts_at_en || p.starts_at,
    location: p.location_en || p.location,
  };
}

/** Ya llegó su hora. Sin fecha nunca vence. */
export const isPast = (iso: string | null | undefined) => !!iso && new Date(iso).getTime() <= Date.now();

/** Margen para la consulta: trae también lo reciente, porque la hora en inglés puede ser posterior. */
export const postsSince = () => new Date(Date.now() - 60 * 86400000).toISOString();

/** Lo vigente en ese idioma, del más próximo al más lejano (sin fecha al final). */
export function upcomingPosts<T extends PublicPost>(posts: T[], locale: string): T[] {
  const time = (p: T) => (p.starts_at ? new Date(p.starts_at).getTime() : Infinity);
  return posts.filter((p) => inLanguage(p, locale)).map((p) => localizePost(p, locale)).filter((p) => !isPast(p.starts_at)).sort((a, b) => time(a) - time(b));
}

/** "Sin hora" se guarda como 11:59 PM de la iglesia: así el evento dura todo ese día. */
export const NO_TIME = "23:59";
const CHURCH_TZ = "America/New_York";
export const hasTime = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: CHURCH_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)) !== NO_TIME;

/** Fecha de un evento; si no tiene hora solo muestra el día. */
export function formatWhen(iso: string, locale: string, options: Intl.DateTimeFormatOptions) {
  if (hasTime(iso)) return new Date(iso).toLocaleString(locale, options);
  const day = { ...options, hour: undefined, minute: undefined, timeZone: CHURCH_TZ };
  return new Date(iso).toLocaleDateString(locale, day);
}
