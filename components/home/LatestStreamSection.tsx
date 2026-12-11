"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

const text = {
  es: { eyebrow: "Último servicio", title: "Mira el último envivo", watch: "Ver en YouTube", play: "Reproducir" },
  en: { eyebrow: "Latest service", title: "Watch the latest livestream", watch: "Watch on YouTube", play: "Play" },
} as const;

/** Último envivo del canal. Carga el reproductor solo al tocar (rápido en móvil). */
export function LatestStreamSection({ videoId, title }: { videoId: string; title: string | null }) {
  const { locale } = useLocale();
  const t = text[locale === "en" ? "en" : "es"];
  const [playing, setPlaying] = useState(false);

  return (
    <section className="bg-brand-sky/40 py-14 sm:py-20" aria-labelledby="latest-stream-title">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="mb-8 text-center">
          <p className="text-xs font-medium uppercase tracking-[0.25em] text-brand-teal">{t.eyebrow}</p>
          <h2 id="latest-stream-title" className="mt-3 text-2xl font-semibold tracking-tight md:text-3xl">{t.title}</h2>
          {title && <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">{title}</p>}
        </div>
        <div className="relative aspect-video overflow-hidden rounded-3xl border border-border bg-black shadow-lg">
          {playing ? (
            <iframe
              className="absolute inset-0 h-full w-full"
              src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1`}
              title={title ?? t.title}
              allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
            />
          ) : (
            <button type="button" onClick={() => setPlaying(true)} aria-label={`${t.play}: ${title ?? ""}`} className="group absolute inset-0 h-full w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
              <span className="absolute left-1/2 top-1/2 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/95 text-brand-navy shadow-xl transition-transform group-hover:scale-110 sm:h-20 sm:w-20">
                <Play className="ml-1 h-7 w-7 fill-current" />
              </span>
            </button>
          )}
        </div>
        <div className="mt-5 text-center">
          <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-teal underline-offset-4 hover:underline">{t.watch}</a>
        </div>
      </div>
    </section>
  );
}
