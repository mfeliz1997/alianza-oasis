'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from '@/components/entre-hermanos/modal';
import { useLanguage } from '@/components/entre-hermanos/language-provider';

type Box = { x: number; y: number; w: number; h: number };
type Corner = 'nw' | 'ne' | 'sw' | 'se';
const MIN = 40;
const presets: { key: string; label: string; ratio: number | null }[] = [
  { key: 'free', label: 'Libre', ratio: null }, { key: '1', label: 'Cuadrada', ratio: 1 }, { key: '4:3', label: '4:3', ratio: 4 / 3 }, { key: '16:9', label: '16:9', ratio: 16 / 9 },
];

const fit = (W: number, H: number, ratio: number | null): Box => {
  if (!ratio) return { x: 0, y: 0, w: W, h: H };
  const w = Math.min(W, H * ratio); const h = w / ratio;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
};

function Cropper({ file, lockSquare, done }: { file: File; lockSquare: boolean; done: (f: File | null) => void }) {
  const { t } = useLanguage();
  const img = useRef<HTMLImageElement>(null);
  const [url, setUrl] = useState('');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [ratio, setRatio] = useState<number | null>(lockSquare ? 1 : null);
  const [box, setBox] = useState<Box>({ x: 0, y: 0, w: 0, h: 0 });
  const drag = useRef<{ mode: 'move' | Corner; px: number; py: number; start: Box } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u); }, [file]);
  const measure = useCallback(() => {
    const el = img.current; if (!el) return;
    const w = el.clientWidth, h = el.clientHeight;
    setSize({ w, h }); setBox(fit(w, h, ratio));
  }, [ratio]);
  useEffect(() => { measure(); }, [measure]);

  const point = (e: React.PointerEvent) => { const r = img.current!.getBoundingClientRect(); return { x: Math.min(Math.max(e.clientX - r.left, 0), size.w), y: Math.min(Math.max(e.clientY - r.top, 0), size.h) }; };
  const begin = (mode: 'move' | Corner) => (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); const p = point(e); drag.current = { mode, px: p.x, py: p.y, start: box }; };
  const moveTo = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const p = point(e);
    if (d.mode === 'move') {
      setBox({ ...d.start, x: Math.min(Math.max(d.start.x + p.x - d.px, 0), size.w - d.start.w), y: Math.min(Math.max(d.start.y + p.y - d.py, 0), size.h - d.start.h) });
      return;
    }
    const s = d.start;
    const ax = d.mode.includes('w') ? s.x + s.w : s.x; // ancla: esquina opuesta
    const ay = d.mode.includes('n') ? s.y + s.h : s.y;
    const sx = p.x >= ax ? 1 : -1, sy = p.y >= ay ? 1 : -1;
    const maxW = sx > 0 ? size.w - ax : ax, maxH = sy > 0 ? size.h - ay : ay;
    let w = Math.abs(p.x - ax), h = Math.abs(p.y - ay);
    if (ratio) { w = Math.max(w, h * ratio); w = Math.min(w, maxW, maxH * ratio); h = w / ratio; }
    else { w = Math.min(w, maxW); h = Math.min(h, maxH); }
    if (w < MIN || h < MIN) return;
    setBox({ x: sx > 0 ? ax : ax - w, y: sy > 0 ? ay : ay - h, w, h });
  };
  const end = () => { drag.current = null; };

  const apply = async () => {
    const el = img.current; if (!el || !size.w) return;
    setBusy(true);
    try {
      const bitmap = await createImageBitmap(file);
      const k = bitmap.width / size.w;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(box.w * k); canvas.height = Math.round(box.h * k);
      canvas.getContext('2d')!.drawImage(bitmap, box.x * k, box.y * k, box.w * k, box.h * k, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(new Error('Foto no válida.')), 'image/jpeg', 0.9));
      done(new File([blob], 'foto.jpg', { type: 'image/jpeg' }));
    } catch { done(file); }
  };

  const corner = (c: Corner) => <span key={c} className={`crop-handle ${c}`} onPointerDown={begin(c)} onPointerMove={moveTo} onPointerUp={end} onPointerCancel={end} />;
  return <Modal title={t('Recortar foto')} close={() => done(null)} wide>
    {!lockSquare && <div className="seg crop-presets" role="group" aria-label={t('Forma')}>{presets.map(p => <button type="button" key={p.key} aria-pressed={ratio === p.ratio} onClick={() => { setRatio(p.ratio); setBox(fit(size.w, size.h, p.ratio)); }}>{t(p.label)}</button>)}</div>}
    <p className="notice">{t('Arrastra el recuadro para moverlo y las esquinas para cambiar su tamaño.')}{!lockSquare && ` ${t('Si no quieres cortarla, toca Subir sin cortar.')}`}</p>
    <div className="crop-stage">
      <div className="crop-frame">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url && <img ref={img} src={url} alt="" draggable={false} onLoad={measure} />}
        {size.w > 0 && <div className="crop-box" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} onPointerDown={begin('move')} onPointerMove={moveTo} onPointerUp={end} onPointerCancel={end}>
          {(['nw', 'ne', 'sw', 'se'] as Corner[]).map(corner)}
        </div>}
      </div>
    </div>
    <div className="modal-actions wrap"><button type="button" className="button secondary" disabled={busy} onClick={() => done(null)}>{t('Cancelar')}</button>{!lockSquare && <button type="button" className="button secondary" disabled={busy} onClick={() => done(file)}>{t('Subir sin cortar')}</button>}<button type="button" className="button primary" disabled={busy || !size.w} onClick={() => void apply()}>{t(busy ? 'Un momento…' : 'Usar esta parte')}</button></div>
  </Modal>;
}

/** Pide recortar una foto antes de subirla. `ask` devuelve la foto recortada, o null si se cancela. */
export function usePhotoCropper() {
  const [job, setJob] = useState<{ file: File; lockSquare: boolean; resolve: (f: File | null) => void } | null>(null);
  const ask = useCallback((file: File, lockSquare = false) => new Promise<File | null>(resolve => setJob({ file, lockSquare, resolve })), []);
  const node = job ? <Cropper file={job.file} lockSquare={job.lockSquare} done={f => { job.resolve(f); setJob(null); }} /> : null;
  return { ask, node };
}
