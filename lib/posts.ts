// Eventos y anuncios: versión por idioma y vencimiento por hora.

export type PublicPost = {
  id: string; kind: "announcement" | "event"; slug: string; title: string; description: string; photos: string[];
  starts_at: string | null; location: string | null; visibility: "public" | "members" | "link"; rsvp_enabled: boolean;
  title_en?: string | null; description_en?: string | null; photos_en?: string[] | null; starts_at_en?: string | null; location_en?: string | null;
  repeat_kind?: RepeatKind; repeat_days?: number[]; repeat_time?: string | null; remind?: Remind;
};

/** Anuncios fijos: none = una sola vez · weekly = ciertos días de la semana · last_of_month = el último (día) de cada mes. */
export type RepeatKind = "none" | "weekly" | "last_of_month";
/** Cuándo resaltarlo en la página: el mismo día, un día antes, ambos o nunca. */
export type Remind = "both" | "day" | "before" | "none";
export const isRepeating = (p: Pick<PublicPost, "repeat_kind">) => !!p.repeat_kind && p.repeat_kind !== "none";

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
  const now = new Date();
  // Los fijos salen por su próxima vez; los que son hoy o mañana (y piden aviso) van primero.
  const time = (p: T) => (isRepeating(p) ? nextOccurrence(p, now)?.getTime() ?? Infinity : p.starts_at ? new Date(p.starts_at).getTime() : Infinity);
  return posts.filter((p) => inLanguage(p, locale)).map((p) => localizePost(p, locale)).filter((p) => isRepeating(p) || !isPast(p.starts_at)).sort((a, b) => time(a) - time(b));
}

const DAY = 86400000;
/** Medianoche (UTC) del día de hoy en Nueva York y minutos desde las 0:00 allá. */
function churchNow(now: Date) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: CHURCH_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const n = (t: string) => Number(f.find((x) => x.type === t)?.value);
  return { day: Date.UTC(n("year"), n("month") - 1, n("day")), minutes: n("hour") * 60 + n("minute") };
}
const minutesOf = (time?: string | null) => { const [h, m] = (time || "00:00").split(":").map(Number); return h * 60 + m; };
const occursOn = (p: Pick<PublicPost, "repeat_kind" | "repeat_days">, ms: number) => {
  const d = new Date(ms);
  if (!p.repeat_days?.includes(d.getUTCDay())) return false;
  return p.repeat_kind !== "last_of_month" || new Date(ms + 7 * DAY).getUTCMonth() !== d.getUTCMonth();
};

/** Cuántos días faltan para la próxima vez (0 = hoy). Hoy deja de contar dos horas después de empezar. */
export function daysUntilNext(p: Pick<PublicPost, "repeat_kind" | "repeat_days" | "repeat_time">, now = new Date()): number | null {
  if (!isRepeating(p) || !p.repeat_days?.length) return null;
  const { day, minutes } = churchNow(now);
  for (let i = 0; i <= 40; i++) {
    if (!occursOn(p, day + i * DAY)) continue;
    if (i === 0 && minutes >= minutesOf(p.repeat_time) + 120) continue;
    return i;
  }
  return null;
}

/** Instante aproximado de la próxima vez, solo para ordenar. */
export function nextOccurrence(p: PublicPost, now = new Date()): Date | null {
  const i = daysUntilNext(p, now);
  return i === null ? null : new Date(churchNow(now).day + i * DAY + minutesOf(p.repeat_time) * 60000);
}

/** "today" / "tomorrow" si hoy o mañana toca y la publicación pidió ese aviso. */
export function reminderFor(p: PublicPost, now = new Date()): "today" | "tomorrow" | null {
  const i = daysUntilNext(p, now);
  const remind = p.remind ?? "both";
  if (i === 0 && (remind === "both" || remind === "day")) return "today";
  if (i === 1 && (remind === "both" || remind === "before")) return "tomorrow";
  return null;
}

/** "5:15 AM" (vacío si no tiene hora). */
export function repeatTime(p: Pick<PublicPost, "repeat_time">, locale: string): string {
  if (!p.repeat_time) return "";
  return new Date(Date.UTC(2023, 0, 1, ...(p.repeat_time.split(":").map(Number) as [number, number]))).toLocaleTimeString(locale === "en" ? "en-US" : "es-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
}

/** "Cada martes, jueves y viernes · 5:15 AM" / "Último viernes de cada mes · 8:00 PM". */
export function repeatLabel(p: Pick<PublicPost, "repeat_kind" | "repeat_days" | "repeat_time">, locale: string): string {
  if (!isRepeating(p) || !p.repeat_days?.length) return "";
  const en = locale === "en";
  const lc = en ? "en-US" : "es-US";
  const days = [...p.repeat_days].sort((a, b) => a - b).map((d) => new Date(Date.UTC(2023, 0, 1 + d)).toLocaleDateString(lc, { weekday: "long", timeZone: "UTC" }));
  const list = new Intl.ListFormat(lc, { type: "conjunction" }).format(days);
  const contiguous = p.repeat_days.length >= 3 && [...p.repeat_days].sort((a, b) => a - b).every((d, i, a) => i === 0 || d === a[i - 1] + 1);
  const range = contiguous ? (en ? `${days[0]} to ${days[days.length - 1]}` : `${days[0]} a ${days[days.length - 1]}`) : "";
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const base = p.repeat_kind === "last_of_month"
    ? (en ? `Last ${days[0]} of every month` : `Último ${days[0]} de cada mes`)
    : range ? cap(range) : en ? `Every ${list}` : `Cada ${list}`;
  const time = repeatTime(p, locale);
  return time ? `${base} · ${time}` : base;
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
