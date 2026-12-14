"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";

/**
 * Comparte el enlace del evento. WhatsApp y las redes muestran solos la foto de portada
 * (ver app/eventos/[slug]/layout.tsx). Donde el navegador no puede compartir, copia el enlace.
 */
export function ShareButton({ url, title, label, copied, className }: {
  url: () => string; title: string; label: string; copied: string; className?: string;
}) {
  const [done, setDone] = useState(false);

  const copy = () => navigator.clipboard.writeText(url()).then(() => { setDone(true); setTimeout(() => setDone(false), 3000); });

  const share = async () => {
    if (!navigator.share) { await copy(); return; }
    try {
      await navigator.share({ title, url: url() });
    } catch (e) {
      if ((e as Error).name !== "AbortError") await copy();
    }
  };

  return (
    <button type="button" className={className} onClick={() => void share()}>
      <Share2 size={18} aria-hidden /> <span aria-live="polite">{done ? copied : label}</span>
    </button>
  );
}
