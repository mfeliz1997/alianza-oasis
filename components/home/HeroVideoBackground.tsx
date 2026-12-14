"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Pause, Play } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { localMedia } from "@/lib/local-media";

const PORTRAIT = "(orientation: portrait)";

/** No se baja el video si la persona pidió ahorrar datos. Si le molesta el movimiento, tiene el botón de pausa. */
function shouldPlayVideo(): boolean {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (connection?.saveData) return false;
  return connection?.effectiveType !== "2g" && connection?.effectiveType !== "slow-2g";
}

/** Fondo del inicio: la foto aparece al instante y encima corre el video (vertical en celular). */
export function HeroVideoBackground() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [playVideo, setPlayVideo] = useState(false);
  const [source, setSource] = useState("");
  const [playing, setPlaying] = useState(false);
  const paused = useRef(false);
  const { locale } = useLocale();

  useEffect(() => {
    const portrait = window.matchMedia(PORTRAIT);
    const pick = () => setSource(portrait.matches ? localMedia.heroVideoPortrait : localMedia.heroVideo);
    pick();
    portrait.addEventListener("change", pick);
    return () => portrait.removeEventListener("change", pick);
  }, []);

  useEffect(() => {
    setPlayVideo(shouldPlayVideo());
  }, []);

  useEffect(() => {
    if (!playVideo || !source) return;
    const video = videoRef.current;
    const root = containerRef.current;
    if (!video || !root) return;

    const tryPlay = () => {
      if (paused.current) return;
      // Safari y Firefox solo arrancan solos si el video está silenciado en el propio elemento.
      video.muted = true;
      void video.play().catch(() => {
        /* autoplay blocked */
      });
    };

    const onReady = () => {
      setReady(true);
      tryPlay();
    };

    video.addEventListener("loadeddata", onReady);
    video.addEventListener("canplay", onReady);

    // Only fetch when hero is on screen
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (video.networkState === HTMLMediaElement.NETWORK_EMPTY) {
            video.load();
          }
          tryPlay();
        } else {
          video.pause();
        }
      },
      { rootMargin: "80px", threshold: 0.05 }
    );
    io.observe(root);

    if (video.readyState >= 2) onReady();

    return () => {
      io.disconnect();
      video.removeEventListener("loadeddata", onReady);
      video.removeEventListener("canplay", onReady);
    };
  }, [source, playVideo]);

  const toggle = () => {
    const video = videoRef.current;
    if (!video) return;
    paused.current = !video.paused;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  };

  return (
    <>
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden
    >
      <motion.div
        className="absolute inset-0"
        initial={{ opacity: 0, scale: 1.06 }}
        animate={{ opacity: ready || !playVideo ? 1 : 0.85, scale: 1.02 }}
        transition={{ duration: 1.2, ease: "easeOut" }}
      >
        <picture>
          <source media={PORTRAIT} srcSet={localMedia.heroPosterPortrait} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={localMedia.heroPoster} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
        </picture>

        {playVideo && source && (
          <video
            key={source}
            ref={videoRef}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            onPlaying={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            className="absolute inset-0 h-full w-full object-cover"
          >
            <source src={source} type="video/mp4" />
          </video>
        )}
      </motion.div>

      <div className="absolute inset-0 bg-black/85" />
      <div
        className="absolute bottom-0 left-0 right-0 h-1 accent-bar opacity-80"
        aria-hidden
      />
    </div>
    {playVideo && source && (
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? (locale === "en" ? "Pause video" : "Pausar video") : locale === "en" ? "Play video" : "Reproducir video"}
        className="absolute right-4 top-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-black/40 text-white/90 transition-colors hover:bg-black/60"
      >
        {playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
      </button>
    )}
    </>
  );
}
