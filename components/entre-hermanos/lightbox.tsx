'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

/** Visor de fotos a pantalla completa. Es un <dialog> para quedar por encima de otras ventanas abiertas. */
export function Lightbox({ photos, start = 0, close }: { photos: string[]; start?: number; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(Math.min(start, photos.length - 1));
  const go = (d: number) => setI(v => (v + d + photos.length) % photos.length);
  useEffect(() => {
    ref.current?.showModal();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <dialog ref={ref} className="lightbox" aria-label="Fotos" onClose={close} onClick={e => { if (e.target === ref.current) close(); }}>
      <button type="button" className="lb-close" aria-label="Cerrar" onClick={close}><X size={26} /></button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photos[i]} alt="" onClick={e => e.stopPropagation()} />
      {photos.length > 1 && <>
        <button type="button" className="lb-nav prev" aria-label="Anterior" onClick={e => { e.stopPropagation(); go(-1); }}><ChevronLeft size={30} /></button>
        <button type="button" className="lb-nav next" aria-label="Siguiente" onClick={e => { e.stopPropagation(); go(1); }}><ChevronRight size={30} /></button>
        <span className="lb-count">{i + 1} / {photos.length}</span>
      </>}
    </dialog>
  );
}
