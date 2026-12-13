// Eventos y anuncios: versión por idioma y vencimiento por hora.

export type PublicPost = {
  id: string; kind: "announcement" | "event"; slug: string; title: string; description: string; photos: string[];
  starts_at: string | null; location: string | null; visibility: "public" | "members" | "link"; rsvp_enabled: boolean;
  title_en?: string | null; description_en?: string | null; photos_en?: string[] | null; starts_at_en?: string | null; location_en?: string | null;
};

/** En inglés usa lo que se escribió en inglés; lo que falte se muestra en español. */
export function localizePost<T extends PublicPost>(p: T, locale: string): T {
  if (locale !== "en") return p;
  return {
    ...p,
    title: p.title_en || p.title,
    description: p.description_en || p.description,
    photos: p.photos_en?.length ? p.photos_en : p.photos,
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
  return posts.map((p) => localizePost(p, locale)).filter((p) => !isPast(p.starts_at)).sort((a, b) => time(a) - time(b));
}
