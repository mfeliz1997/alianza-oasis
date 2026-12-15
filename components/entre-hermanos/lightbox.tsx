'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useLanguage } from '@/components/entre-hermanos/language-provider';

const ZOOM = 2.5;

/** Visor de fotos a pantalla completa. Es un <dialog> para quedar por encima de otras ventanas abiertas. */
export function Lightbox({ photos, start = 0, close, caption, detail, alt = '' }: { photos: string[]; start?: number; close: () => void; caption?: string; detail?: string; alt?: string }) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(Math.min(start, photos.length - 1));
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const go = (d: number) => { setZoom(null); setI(v => (v + d + photos.length) % photos.length); };
  useEffect(() => {
    ref.current?.showModal();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Doble toque o clic: acerca justo donde se tocó; otro más lo devuelve.
  const toggleZoom = (e: React.MouseEvent<HTMLImageElement>) => {
    e.stopPropagation();
    if (zoom) { setZoom(null); return; }
    const r = e.currentTarget.getBoundingClientRect();
    setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
  };
  const download = async () => {
    const url = photos[i];
    try {
      const blob = await (await fetch(url)).blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(caption || 'foto').replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.jpg`;
      a.click(); URL.revokeObjectURL(a.href);
    } catch { window.open(url, '_blank', 'noopener,noreferrer'); }
  };
  return (
    <dialog ref={ref} className="lightbox" aria-label={caption || t('Fotos')} onClose={close} onClick={e => { if (e.target === ref.current) close(); }}>
      <div className="lb-bar" onClick={e => e.stopPropagation()}>
        <button type="button" aria-label={zoom ? t('Alejar') : t('Acercar')} onClick={() => setZoom(zoom ? null : { x: 50, y: 50 })}>{zoom ? <ZoomOut size={22} /> : <ZoomIn size={22} />}</button>
        <button type="button" aria-label={t('Descargar foto')} onClick={() => void download()}><Download size={22} /></button>
        <button type="button" aria-label={t('Cerrar')} onClick={close}><X size={26} /></button>
      </div>
      <div className="lb-stage" onClick={e => { if (e.target === e.currentTarget) close(); }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos[i]} alt={alt || caption || ''} className={zoom ? 'zoomed' : ''} style={zoom ? { transformOrigin: `${zoom.x}% ${zoom.y}%`, transform: `scale(${ZOOM})` } : undefined} onClick={toggleZoom} draggable={false} />
      </div>
      {(caption || detail) && <div className="lb-caption" onClick={e => e.stopPropagation()}>{caption && <strong>{caption}</strong>}{detail && <span>{detail}</span>}</div>}
      {photos.length > 1 && <>
        <button type="button" className="lb-nav prev" aria-label={t('Anterior')} onClick={e => { e.stopPropagation(); go(-1); }}><ChevronLeft size={30} /></button>
        <button type="button" className="lb-nav next" aria-label={t('Siguiente')} onClick={e => { e.stopPropagation(); go(1); }}><ChevronRight size={30} /></button>
        <span className="lb-count">{i + 1} / {photos.length}</span>
      </>}
    </dialog>
  );
}
