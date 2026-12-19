"use client";

import { useCallback, useEffect, useState } from "react";
import { useLive } from "@/lib/use-live";
import Link from "next/link";
import { CalendarDays, MapPin } from "lucide-react";
import { supabase, churchId } from "@/lib/entre-hermanos/supabase";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatWhen, isPast, isRepeating, postsSince, reminderFor, repeatLabel, upcomingPosts, type PublicPost } from "@/lib/posts";

export type CmsEvent = { id: string; title: string; startDate: string; imageUrl: string | null; imageAlt: string };

type Item = {
  id: string; title: string; date: string | null; image: string | null; imageAlt: string; badge: string | null;
  members: boolean; repeat?: string; reminder?: "today" | "tomorrow" | null; description?: string; location?: string | null; href?: string; cta?: string;
};

const text = {
  es: { event: "Evento", news: "Anuncio", members: "Solo miembros", rsvp: "Confirmar asistencia", more: "Ver más", today: "Hoy", tomorrow: "Mañana" },
  en: { event: "Event", news: "Announcement", members: "Members only", rsvp: "RSVP", more: "Learn more", today: "Today", tomorrow: "Tomorrow" },
} as const;

/** Próximos eventos del CMS + eventos y anuncios publicados desde /admin, juntos y ordenados por fecha. */
export function UpcomingFeed({ cms, eyebrow, title, viewAll, empty }: { cms: CmsEvent[]; eyebrow: string; title: string; viewAll: string; empty: string }) {
  const { locale } = useLocale();
  const t = text[locale === "en" ? "en" : "es"];
  const [posts, setPosts] = useState<PublicPost[]>([]);

  const load = useCallback(async () => {
    if (!supabase) return;
    await supabase
      .from("eh_posts")
      .select("*")
      .eq("church_id", churchId)
      .eq("published", true)
      .neq("visibility", "link")
      .or(`starts_at.is.null,starts_at.gte.${postsSince()}`)
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data }) => setPosts((data as PublicPost[]) ?? []));
  }, []);
  useEffect(() => { void load(); }, [load]);
  useLive(load, ["eh_posts"]);

  let items: Item[] = [
    ...cms.filter((e) => !isPast(e.startDate)).map<Item>((e) => ({ id: `cms-${e.id}`, title: e.title, date: e.startDate, image: e.imageUrl, imageAlt: e.imageAlt, badge: null, members: false })),
    ...upcomingPosts(posts, locale).map<Item>((p) => ({
      id: p.id, title: p.title, date: p.starts_at, image: p.photos[0] ?? null, imageAlt: "", badge: p.kind === "event" ? t.event : t.news,
      members: p.visibility === "members", repeat: isRepeating(p) ? repeatLabel(p, locale) : undefined, reminder: isRepeating(p) ? reminderFor(p) : null, description: p.description, location: p.location, href: `/eventos/${p.slug}`, cta: p.rsvp_enabled ? t.rsvp : t.more,
    })),
  ].sort((a, b) => (a.date ? new Date(a.date).getTime() : Infinity) - (b.date ? new Date(b.date).getTime() : Infinity));
  // Lo que es hoy o mañana va primero; los fijos que no, quedan en el orden de su próxima vez.
  const rank = (i: Item) => (i.reminder ? 0 : 1);
  items.sort((a, b) => rank(a) - rank(b));

  const fmt = (iso: string) => formatWhen(iso, locale === "en" ? "en-US" : "es-US", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  return (
    <section id="events" className="border-t border-border bg-white py-14 sm:py-20 md:py-24">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 md:px-8">
        <div className="mb-8 flex items-end justify-between gap-4 sm:mb-10">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.25em] text-muted-foreground">{eyebrow}</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">{title}</h2>
          </div>
          <Link href="/events" className="text-sm font-medium text-primary hover:underline">{viewAll}</Link>
        </div>

        {items.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border bg-brand-sky/40 py-10 text-center">
            <p className="text-muted-foreground">{empty}</p>
          </div>
        ) : (
          <ul className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 [scrollbar-width:thin] sm:mx-0 sm:px-0">
            {items.map((it) => {
              const body = (
                <>
                  <div className={`relative overflow-hidden bg-brand-sky ${it.repeat ? "aspect-video" : "aspect-[4/3]"}`}>
                    {it.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.image} alt={it.imageAlt} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-brand-teal"><CalendarDays className="h-12 w-12" aria-hidden /></div>
                    )}
                    {it.badge && <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-primary shadow-sm">{it.badge}</span>}
                    {it.reminder && <span className="absolute bottom-3 left-3 rounded-full bg-red-600 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white shadow-md">{it.reminder === "today" ? t.today : t.tomorrow}</span>}
                    {it.members && <span className="absolute right-3 top-3 rounded-full bg-brand-gold px-3 py-1 text-xs font-semibold text-white shadow-sm">{t.members}</span>}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-5">
                    {it.repeat ? <p className="flex items-center gap-1.5 text-sm font-medium text-brand-teal"><CalendarDays className="h-4 w-4" aria-hidden />{it.repeat}</p> : it.date && <p className="flex items-center gap-1.5 text-sm font-medium text-brand-teal"><CalendarDays className="h-4 w-4" aria-hidden />{fmt(it.date)}</p>}
                    <h3 className="text-lg font-semibold leading-snug text-primary">{it.title}</h3>
                    {it.description && <p className="line-clamp-2 text-sm text-muted-foreground">{it.description}</p>}
                    {it.location && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="h-4 w-4" aria-hidden />{it.location}</p>}
                    {it.cta && <span className="mt-auto pt-2 text-sm font-semibold text-primary group-hover:underline">{it.cta} →</span>}
                  </div>
                </>
              );
              const cls = "group flex h-full w-[82%] shrink-0 snap-start flex-col overflow-hidden rounded-3xl border border-border bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg sm:w-[calc(50%-8px)] md:w-[calc(33.333%-11px)]";
              return <li key={it.id} className="contents">{it.href ? <Link href={it.href} className={cls}>{body}</Link> : <article className={cls}>{body}</article>}</li>;
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
