"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, X } from "lucide-react";
import { supabase, churchId } from "@/lib/entre-hermanos/supabase";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatWhen, isRepeating, postsSince, reminderFor, repeatTime, upcomingPosts, type PublicPost } from "@/lib/posts";

const SEEN_KEY = "event-popup-seen";
// Los avisos de hoy y mañana (anuncios fijos) salen una sola vez al día.
const DAY_KEY = "event-popup-day";
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
const dayShown = () => { try { return localStorage.getItem(DAY_KEY) === today(); } catch { return false; } };
type Reminder = { post: PublicPost; when: "today" | "tomorrow" };
const text = {
  es: { next: "Próximo evento", rsvp: "Confirmar asistencia", more: "Ver más", close: "Cerrar", prev: "Anterior", nxt: "Siguiente", soon: "Hoy y mañana", today: "Hoy", tomorrow: "Mañana", fresh: "Nuevo" },
  en: { next: "Upcoming event", rsvp: "RSVP", more: "Learn more", close: "Close", prev: "Previous", nxt: "Next", soon: "Today & tomorrow", today: "Today", tomorrow: "Tomorrow", fresh: "New" },
} as const;

const seenIds = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); } catch { return []; } };

/** Tarjeta en el inicio: eventos nuevos (una vez cada uno) y lo fijo de hoy y mañana (una vez al día), todo en una sola ventana. */
export function EventPopup() {
  const { locale } = useLocale();
  const t = text[locale === "en" ? "en" : "es"];
  const path = usePathname();
  const [events, setEvents] = useState<PublicPost[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (path !== "/" || !supabase) return;
    let timer: number | undefined;
    void supabase
      .from("eh_posts")
      .select("*")
      .eq("church_id", churchId)
      .eq("published", true)
      .eq("visibility", "public")
      .or(`starts_at.is.null,starts_at.gte.${postsSince()}`)
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data }) => {
        const seen = seenIds();
        const all = upcomingPosts((data as PublicPost[]) ?? [], locale);
        const fresh = all.filter((e) => e.kind === "event" && !isRepeating(e) && !seen.includes(e.id)).slice(0, 3);
        // Lo fijo que toca hoy o mañana (según lo que pidió cada anuncio), una sola vez al día.
        const soon: Reminder[] = dayShown() ? [] : all.flatMap((p) => { const when = isRepeating(p) ? reminderFor(p) : null; return when ? [{ post: p, when }] : []; })
          .sort((a, b) => (a.when === b.when ? (a.post.repeat_time || "").localeCompare(b.post.repeat_time || "") : a.when === "today" ? -1 : 1));
        if (!fresh.length && !soon.length) return;
        setEvents(fresh); setReminders(soon);
        // Se marca como visto al mostrarse, aunque la persona se vaya sin cerrarlo.
        timer = window.setTimeout(() => {
          setOpen(true);
          try { if (soon.length) localStorage.setItem(DAY_KEY, today()); } catch {}
          try { localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...seen, ...fresh.map((e) => e.id)])].slice(-50))); } catch {}
        }, 2000);
      });
    return () => window.clearTimeout(timer);
  }, [path, locale]);

  const close = useCallback(() => setOpen(false), []);

  // Avisa al resto de la página (p. ej. a la petición de notificaciones) para no mostrar dos ventanas a la vez.
  useEffect(() => {
    document.documentElement.dataset.popup = open ? "open" : "";
    if (!open) window.dispatchEvent(new Event("popup:closed"));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  const ev = events[index];
  const listMode = reminders.length > 0;
  // El título dice solo el día que toca; si hay de los dos, dice ambos.
  const hasToday = reminders.some((r) => r.when === "today"), hasTomorrow = reminders.some((r) => r.when === "tomorrow");
  const heading = hasToday && hasTomorrow ? t.soon : hasToday ? t.today : hasTomorrow ? t.tomorrow : t.fresh;
  const fmt = (iso: string) => formatWhen(iso, locale === "en" ? "en-US" : "es-US", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

  return (
    <AnimatePresence>
      {open && (listMode || ev) && (
        <motion.div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
          onClick={close}
        >
          <motion.div
            role="dialog" aria-modal="true" aria-label={listMode ? heading : ev?.title}
            className="relative w-full max-w-md overflow-hidden rounded-t-[2rem] bg-white shadow-2xl sm:rounded-[2rem]"
            initial={{ y: 60, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", damping: 26, stiffness: 260 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button ref={closeRef} type="button" onClick={close} aria-label={t.close} className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/60">
              <X className="h-5 w-5" />
            </button>
            {listMode ? <div className="max-h-[85vh] overflow-y-auto p-6 pb-7">
              <h2 className="pr-10 text-2xl font-semibold tracking-tight text-primary">{heading}</h2>
              <ul className="mt-4 space-y-3">
                {reminders.map(({ post, when }) => (
                  <li key={post.id}><Link href={`/eventos/${post.slug}`} onClick={close} className="flex items-center gap-3 rounded-2xl border border-border p-3 transition hover:bg-brand-sky/40">
                    <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide text-white ${when === "today" ? "bg-red-600" : "bg-brand-teal"}`}>{when === "today" ? t.today : t.tomorrow}</span>
                    <span className="min-w-0"><strong className="block truncate text-primary">{post.title}</strong><span className="text-sm text-muted-foreground">{[repeatTime(post, locale), post.location].filter(Boolean).join(" · ")}</span></span>
                  </Link></li>
                ))}
                {events.map((e) => (
                  <li key={e.id}><Link href={`/eventos/${e.slug}`} onClick={close} className="flex items-center gap-3 rounded-2xl border border-border p-3 transition hover:bg-brand-sky/40">
                    <span className="shrink-0 rounded-full bg-brand-gold px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">{t.fresh}</span>
                    <span className="min-w-0"><strong className="block truncate text-primary">{e.title}</strong><span className="text-sm text-muted-foreground">{e.starts_at ? fmt(e.starts_at) : ""}</span></span>
                  </Link></li>
                ))}
              </ul>
            </div> : ev && <>
            <div className="relative aspect-[16/11] bg-brand-sky">
              {ev.photos[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={ev.id} src={ev.photos[0]} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center bg-gradient-to-br from-brand-sky to-brand-gold/30 text-brand-teal"><CalendarDays className="h-14 w-14" aria-hidden /></div>
              )}
              <span className="absolute left-4 top-4 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary shadow-sm">{t.next}</span>
              {events.length > 1 && (
                <>
                  <button type="button" aria-label={t.prev} onClick={() => setIndex((i) => (i + events.length - 1) % events.length)} className="absolute left-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-primary shadow"><ChevronLeft className="h-5 w-5" /></button>
                  <button type="button" aria-label={t.nxt} onClick={() => setIndex((i) => (i + 1) % events.length)} className="absolute right-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-primary shadow"><ChevronRight className="h-5 w-5" /></button>
                  <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
                    {events.map((e, i) => <span key={e.id} className={`h-1.5 rounded-full transition-all ${i === index ? "w-5 bg-white" : "w-1.5 bg-white/60"}`} />)}
                  </div>
                </>
              )}
            </div>
            <div className="space-y-3 p-6 pb-7">
              <h2 className="text-2xl font-semibold leading-tight tracking-tight text-primary">{ev.title}</h2>
              {ev.starts_at && <p className="flex items-center gap-2 font-medium capitalize text-brand-teal"><CalendarDays className="h-5 w-5 shrink-0" aria-hidden />{fmt(ev.starts_at)}</p>}
              {ev.location && <p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="h-4 w-4 shrink-0" aria-hidden />{ev.location}</p>}
              <Link href={`/eventos/${ev.slug}`} onClick={close} className="mt-2 flex h-14 w-full items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-foreground transition hover:bg-primary/90">
                {ev.rsvp_enabled ? t.rsvp : t.more}
              </Link>
            </div>
            </>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
