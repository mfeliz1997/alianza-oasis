"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, MapPin } from "lucide-react";
import { useLive } from "@/lib/use-live";
import { supabase } from "@/lib/entre-hermanos/supabase";
import { normalizePhone, formatPhone } from "@/lib/entre-hermanos/directory";
import { useLocale } from "@/components/providers/LocaleProvider";
import { ShareButton } from "@/components/events/ShareButton";
import { AddToCalendar } from "@/components/events/AddToCalendar";
import { formatWhen, hasTime, inLanguage, isPast, isRepeating, localizePost, repeatLabel, type PublicPost } from "@/lib/posts";

type Post = PublicPost & { capacity: number | null; seats_taken: number; max_per_person?: number };

const text = {
  es: {
    loading: "Cargando…", past: "Este evento ya pasó.", missing: "No encontramos esta publicación. Puede que ya no esté disponible.",
    rsvpTitle: "Confirma tu asistencia", name: "Tu nombre", phone: "Tu teléfono", guests: "¿Cuántas personas van?", send: "Confirmar",
    ok: "¡Listo! Tu asistencia está confirmada.",
    already: "Ya te registraste en este evento.", alreadyWith: "Registrado a nombre de", people: "personas", soldOut: "Cupos agotados", soldOutText: "Ya se completó el cupo de este evento. ¡Gracias por tu interés!", tooMany: "Superaste el máximo de personas por inscripción.",
    full: "Ya no quedan cupos para este evento.", closed: "El registro para este evento está cerrado.", invalid: "Revisa tu nombre y tu teléfono (10 dígitos).",
    busy: "Hay mucho movimiento. Inténtalo de nuevo en un momento.", error: "No pudimos enviar tu confirmación. Inténtalo otra vez.", left: "cupos disponibles", home: "Volver al inicio", maxPeople: "Máximo permitido", members: "Solo para miembros de Entre Hermanos", share: "Compartir", copied: "Enlace copiado", onlySpanish: "Esta publicación solo está en español.", viewSpanish: "Ver en español",
  },
  en: {
    loading: "Loading…", past: "This event has already happened.", missing: "We couldn't find this post. It may no longer be available.",
    rsvpTitle: "Confirm your attendance", name: "Your name", phone: "Your phone", guests: "How many people are coming?", send: "Confirm",
    ok: "Done! Your attendance is confirmed.",
    already: "You already registered for this event.", alreadyWith: "Registered as", people: "people", soldOut: "Sold out", soldOutText: "This event is full. Thank you for your interest!", tooMany: "That is more than the maximum people per registration.",
    full: "There are no spots left for this event.", closed: "Registration for this event is closed.", invalid: "Check your name and phone (10 digits).",
    busy: "It's busy right now. Please try again in a moment.", error: "We couldn't send your confirmation. Please try again.", left: "spots left", home: "Back to home", maxPeople: "Maximum allowed", members: "For Entre Hermanos members only", share: "Share", copied: "Link copied", onlySpanish: "This post is only available in Spanish.", viewSpanish: "View in Spanish",
  },
} as const;

export default function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { locale, setLocale } = useLocale();
  const t = text[locale === "en" ? "en" : "es"];
  const [raw, setPost] = useState<Post | null | undefined>(undefined);
  const post = raw && localizePost(raw, locale);
  const [photo, setPhoto] = useState(0);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [guests, setGuests] = useState(1);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string>("");
  const [mine, setMine] = useState<{ name: string; guests: number } | null>(null);
  const storeKey = `rsvp:${slug}`;
  useEffect(() => {
    try { const v = localStorage.getItem(storeKey); setMine(v ? JSON.parse(v) : null); } catch { setMine(null); }
  }, [storeKey]);

  const load = async () => {
    if (!supabase) { setPost(null); return; }
    const { data } = await supabase.rpc("eh_get_post", { p_slug: slug });
    setPost((data as Post[] | null)?.[0] ?? null);
  };
  useEffect(() => setPhoto(0), [locale]);
  useEffect(() => { void load(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
  useLive(load, ["eh_posts"]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || busy) return;
    setBusy(true); setResult("");
    const { data, error } = await supabase.rpc("eh_rsvp", { p_slug: slug, p_name: name, p_phone: normalizePhone(phone), p_guests: safeGuests });
    setBusy(false);
    if (error) { setResult(t.error); return; }
    if (data === "ok" || data === "already") {
      const saved = { name, guests: safeGuests };
      try { localStorage.setItem(storeKey, JSON.stringify(saved)); } catch {}
      setMine(saved);
      if (data === "ok") { setResult(t.ok); await load(); } else setResult(t.already);
      return;
    }
    setResult(data === "full" ? t.full : data === "closed" ? t.closed : data === "busy" ? t.busy : data === "too_many" ? t.tooMany : t.invalid);
  };

  if (post === undefined) return <div className="mx-auto max-w-3xl px-4 py-20 text-center text-muted-foreground">{t.loading}</div>;
  if (post === null) return <div className="mx-auto max-w-3xl space-y-6 px-4 py-20 text-center text-muted-foreground"><p>{t.missing}</p><Link href="/" className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-white px-5 text-sm font-semibold text-primary shadow-sm transition hover:border-primary hover:bg-primary hover:text-primary-foreground"><ArrowLeft className="h-4 w-4" aria-hidden />{t.home}</Link></div>;
  if (!inLanguage(post, locale)) return <div className="mx-auto max-w-3xl space-y-6 px-4 py-20 text-center text-muted-foreground"><p>{t.onlySpanish}</p><button type="button" onClick={() => setLocale("es")} className="inline-flex h-11 items-center rounded-full border border-border bg-white px-5 text-sm font-semibold text-primary shadow-sm transition hover:border-primary hover:bg-primary hover:text-primary-foreground">{t.viewSpanish}</button></div>;
  const spotsLeft = post.capacity ? Math.max(0, post.capacity - post.seats_taken) : null;
  const maxGuests = Math.max(1, Math.min(post.max_per_person ?? 10, spotsLeft ?? 10));
  const safeGuests = Math.min(guests, maxGuests);
  const past = post.kind === "event" && isPast(post.starts_at);

  return (
    <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
      <div className="mb-6"><Link href="/" className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-white px-5 text-sm font-semibold text-primary shadow-sm transition hover:border-primary hover:bg-primary hover:text-primary-foreground"><ArrowLeft className="h-4 w-4" aria-hidden />{t.home}</Link></div>
      {post.photos.length > 0 && (
        <div className="mb-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={post.photos[photo] ?? post.photos[0]} alt="" className={`w-full rounded-3xl shadow-md ${isRepeating(post) ? "aspect-video object-contain" : "aspect-[4/3] object-cover"}`} />
          {post.photos.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {post.photos.map((u, i) => (
                <button key={u} type="button" onClick={() => setPhoto(i)} aria-label={`${i + 1}`} className={`h-16 w-20 shrink-0 overflow-hidden rounded-xl border-2 ${i === photo ? "border-brand-teal" : "border-transparent opacity-70"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt="" loading="lazy" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {post.visibility === "members" && <p className="mb-3 inline-block rounded-full bg-brand-gold px-3 py-1 text-xs font-semibold text-white">{t.members}</p>}
      <h1 className="text-3xl font-semibold tracking-tight text-primary sm:text-4xl">{post.title}</h1>
      <div className="mt-4 space-y-2 text-muted-foreground">
        {isRepeating(post) && <p className="flex items-center gap-2 text-lg font-medium text-brand-teal"><CalendarDays className="h-5 w-5" aria-hidden />{repeatLabel(post, locale)}</p>}
        {post.starts_at && (
          <p className="flex items-center gap-2 text-lg font-medium text-brand-teal">
            <CalendarDays className="h-5 w-5" aria-hidden />
            {formatWhen(post.starts_at, locale === "en" ? "en-US" : "es-US", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}
          </p>
        )}
        {post.location && <p className="flex items-center gap-2"><MapPin className="h-5 w-5" aria-hidden />{post.location}</p>}
      </div>
      {post.description && <p className="mt-6 whitespace-pre-line text-lg leading-relaxed">{post.description}</p>}
      <ShareButton url={() => `${window.location.origin}/eventos/${slug}`} title={post.title} label={t.share} copied={t.copied} className="mt-6 inline-flex h-12 items-center gap-2 rounded-full border border-primary px-6 text-base font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground" />
      {post.kind === "event" && post.starts_at && !past && (
        <AddToCalendar className="ml-3 mt-6 align-top" title={post.title} start={post.starts_at} allDay={!hasTime(post.starts_at)} location={post.location} description={post.description} url={typeof window !== "undefined" ? `${window.location.origin}/eventos/${slug}` : undefined} locale={locale === "en" ? "en" : "es"} />
      )}

      {past && <p className="mt-8 rounded-3xl border border-border bg-brand-sky/40 p-6 text-lg font-medium text-primary" role="status">{t.past}</p>}

      {post.rsvp_enabled && mine && (
        <div className="mt-10 space-y-3 rounded-3xl border border-border bg-brand-sky/40 p-6 sm:p-8" role="status">
          <h2 className="text-xl font-semibold text-primary">{result || t.already}</h2>
          <p className="text-base text-muted-foreground">{t.alreadyWith} <strong className="text-primary">{mine.name}</strong> · {mine.guests} {t.people}</p>
          <Link href="/" className="inline-flex h-12 items-center justify-center rounded-full border border-primary px-6 text-base font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground">{t.home}</Link>
        </div>
      )}
      {post.rsvp_enabled && !past && !mine && spotsLeft === 0 && (
        <div className="mt-10 space-y-3 rounded-3xl border border-border bg-brand-sky/40 p-6 sm:p-8" role="status">
          <h2 className="text-xl font-semibold text-primary">{t.soldOut}</h2>
          <p className="text-base text-muted-foreground">{t.soldOutText}</p>
          <Link href="/" className="inline-flex h-12 items-center justify-center rounded-full border border-primary px-6 text-base font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground">{t.home}</Link>
        </div>
      )}
      {post.rsvp_enabled && !past && !mine && spotsLeft !== 0 && (
        <form onSubmit={submit} className="mt-10 space-y-4 rounded-3xl border border-border bg-brand-sky/40 p-6 sm:p-8">
          <h2 className="text-xl font-semibold text-primary">{t.rsvpTitle}</h2>
          {spotsLeft !== null && <p className="text-sm font-medium text-brand-teal">{`${spotsLeft} ${t.left}`}</p>}
          <label className="block text-base font-medium">{t.name}
            <input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-12 w-full rounded-2xl border border-border bg-white px-4 text-lg outline-none focus:border-brand-teal focus:ring-4 focus:ring-brand-teal/20" />
          </label>
          <label className="block text-base font-medium">{t.phone}
            <input required type="tel" inputMode="tel" autoComplete="tel" maxLength={30} value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} placeholder="914-555-0123" className="mt-1 h-12 w-full rounded-2xl border border-border bg-white px-4 text-lg outline-none focus:border-brand-teal focus:ring-4 focus:ring-brand-teal/20" />
          </label>
          <label className="block text-base font-medium">{t.guests}
            <select value={safeGuests} onChange={(e) => setGuests(Number(e.target.value))} className="mt-1 h-12 w-full rounded-2xl border border-border bg-white px-4 text-lg outline-none focus:border-brand-teal focus:ring-4 focus:ring-brand-teal/20">
              {Array.from({ length: maxGuests }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          {result && (
            <div role="status" className="space-y-3 rounded-2xl bg-white p-4 text-base font-medium text-primary">
              <p>{result}</p>
              <Link href="/" className="inline-flex h-12 items-center justify-center rounded-full border border-primary px-6 text-base font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground">{t.home}</Link>
            </div>
          )}
          <button disabled={busy} className="h-14 w-full rounded-full bg-primary text-lg font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50">{busy ? "…" : t.send}</button>
        </form>
      )}
    </article>
  );
}
