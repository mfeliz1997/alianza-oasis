"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, X } from "lucide-react";
import { supabase, churchId } from "@/lib/entre-hermanos/supabase";
import { useLocale } from "@/components/providers/LocaleProvider";

type Ev = { id: string; slug: string; title: string; photos: string[]; starts_at: string; location: string | null; rsvp_enabled: boolean };

const SEEN_KEY = "event-popup-seen";
const text = {
  es: { next: "Próximo evento", rsvp: "Confirmar asistencia", more: "Ver más", close: "Cerrar", prev: "Anterior", nxt: "Siguiente" },
  en: { next: "Upcoming event", rsvp: "RSVP", more: "Learn more", close: "Close", prev: "Previous", nxt: "Next" },
} as const;

const seenIds = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); } catch { return []; } };

/** Tarjeta con el evento más próximo: sale una vez por evento, solo en el inicio. */
export function EventPopup() {
  const { locale } = useLocale();
  const t = text[locale === "en" ? "en" : "es"];
  const path = usePathname();
  const [events, setEvents] = useState<Ev[]>([]);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (path !== "/" || !supabase) return;
    let timer: number | undefined;
    const since = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
    void supabase
      .from("eh_posts")
      .select("id,slug,title,photos,starts_at,location,rsvp_enabled")
      .eq("church_id", churchId)
      .eq("published", true)
      .eq("kind", "event")
      .eq("visibility", "public")
      .gte("starts_at", since)
      .order("starts_at", { ascending: true })
      .limit(5)
      .then(({ data }) => {
        const seen = seenIds();
        const fresh = ((data as Ev[]) ?? []).filter((e) => !seen.includes(e.id)).slice(0, 3);
        if (!fresh.length) return;
        setEvents(fresh);
        timer = window.setTimeout(() => setOpen(true), 2000);
      });
    return () => window.clearTimeout(timer);
  }, [path]);

  const close = useCallback(() => {
    setOpen(false);
    const seen = new Set(seenIds());
    events.forEach((e) => seen.add(e.id));
    try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-50))); } catch {}
  }, [events]);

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
  const fmt = (iso: string) => new Date(iso).toLocaleString(locale === "en" ? "en-US" : "es-US", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

  return (
    <AnimatePresence>
      {open && ev && (
        <motion.div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
          onClick={close}
        >
          <motion.div
            role="dialog" aria-modal="true" aria-label={ev.title}
            className="relative w-full max-w-md overflow-hidden rounded-t-[2rem] bg-white shadow-2xl sm:rounded-[2rem]"
            initial={{ y: 60, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", damping: 26, stiffness: 260 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button ref={closeRef} type="button" onClick={close} aria-label={t.close} className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/60">
              <X className="h-5 w-5" />
            </button>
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
              <p className="flex items-center gap-2 font-medium capitalize text-brand-teal"><CalendarDays className="h-5 w-5 shrink-0" aria-hidden />{fmt(ev.starts_at)}</p>
              {ev.location && <p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="h-4 w-4 shrink-0" aria-hidden />{ev.location}</p>}
              <Link href={`/eventos/${ev.slug}`} onClick={close} className="mt-2 flex h-14 w-full items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-foreground transition hover:bg-primary/90">
                {ev.rsvp_enabled ? t.rsvp : t.more}
              </Link>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
