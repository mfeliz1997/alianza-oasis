"use client";

import { useEffect, useState } from "react";
import { Share2 } from "lucide-react";

/**
 * Comparte un evento con su foto de portada (WhatsApp, mensajes, etc.).
 * Donde el navegador no puede compartir, copia el enlace.
 */
export function ShareButton({ url, title, image, label, copied, className }: {
  url: () => string; title: string; image?: string; label: string; copied: string; className?: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [done, setDone] = useState(false);

  // La foto se baja antes: algunos teléfonos solo dejan compartir justo al tocar.
  useEffect(() => {
    setFile(null);
    if (!image || !("canShare" in navigator)) return;
    let active = true;
    void fetch(image)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error())))
      .then((b) => { if (active) setFile(new File([b], "portada.jpg", { type: b.type || "image/jpeg" })); })
      .catch(() => {});
    return () => { active = false; };
  }, [image]);

  const copy = () => navigator.clipboard.writeText(url()).then(() => { setDone(true); setTimeout(() => setDone(false), 3000); });

  const share = async () => {
    const link = url();
    if (!navigator.share) { await copy(); return; }
    const withPhoto = file ? { files: [file], title, text: `${title}\n${link}` } : null;
    try {
      await navigator.share(withPhoto && navigator.canShare(withPhoto) ? withPhoto : { title, text: title, url: link });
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
