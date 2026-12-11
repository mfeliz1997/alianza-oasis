"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, MapPin } from "lucide-react";
import { supabase, churchId } from "@/lib/entre-hermanos/supabase";
import { useLocale } from "@/components/providers/LocaleProvider";

type Post = {
  id: string; kind: "announcement" | "event"; slug: string; title: string; description: string; photos: string[];
  starts_at: string | null; location: string | null; visibility: "public" | "members" | "link"; rsvp_enabled: boolean;
};

/** Eventos y anuncios publicados desde /admin (Entre Hermanos). Devuelve las tarjetas, o nada si no hay. */
export function PostsEventsList({ cmsCount, empty }: { cmsCount: number; empty: string }) {
  const { locale } = useLocale();
  const en = locale === "en";
  const [posts, setPosts] = useState<Post[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const since = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
    void supabase
      .from("eh_posts")
      .select("id,kind,slug,title,description,photos,starts_at,location,visibility,rsvp_enabled")
      .eq("church_id", churchId)
      .eq("published", true)
      .neq("visibility", "link")
      .or(`starts_at.is.null,starts_at.gte.${since}`)
      .order("starts_at", { ascending: true, nullsFirst: false })
      .limit(50)
      .then(({ data }) => {
        setPosts((data as Post[]) ?? []);
        setLoaded(true);
      });
  }, []);

  if (!posts.length) {
    if (!loaded || cmsCount > 0) return null;
    return (
      <div className="rounded-2xl border border-border py-16 text-center">
        <p className="text-muted-foreground">{empty}</p>
      </div>
    );
  }

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString(en ? "en-US" : "es-US", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <ul className={`grid gap-8 md:grid-cols-2 ${cmsCount > 0 ? "mt-8" : ""}`}>
      {posts.map((p) => (
        <li key={p.id}>
          <Link href={`/eventos/${p.slug}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-sm transition hover:shadow-lg">
            <div className="relative aspect-[16/10] bg-muted">
              {p.photos[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.photos[0]} alt="" loading="lazy" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-brand-teal"><CalendarDays className="h-12 w-12" aria-hidden /></div>
              )}
              <span className="absolute left-4 top-4 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-primary shadow-sm">
                {p.kind === "event" ? (en ? "Event" : "Evento") : (en ? "Announcement" : "Anuncio")}
              </span>
              {p.visibility === "members" && (
                <span className="absolute right-4 top-4 rounded-full bg-brand-gold px-3 py-1 text-xs font-semibold text-white shadow-sm">
                  {en ? "Members only" : "Solo miembros"}
                </span>
              )}
            </div>
            <div className="flex flex-1 flex-col p-6">
              {p.starts_at && <time dateTime={p.starts_at} className="text-xs font-medium uppercase tracking-wide text-brand-teal">{fmt(p.starts_at)}</time>}
              <h2 className="mt-2 text-xl font-semibold tracking-tight">{p.title}</h2>
              {p.location && <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="h-4 w-4" aria-hidden />{p.location}</p>}
              <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{p.description}</p>
              <span className="mt-auto pt-4 text-sm font-semibold text-primary group-hover:underline">
                {p.rsvp_enabled ? (en ? "RSVP" : "Confirmar asistencia") : (en ? "Learn more" : "Ver más")} →
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
