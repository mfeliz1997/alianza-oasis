'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { useLanguage } from '@/components/entre-hermanos/language-provider';

type Options = { title: string; message?: string; confirm: string; cancel?: string; danger?: boolean };
type Open = Options & { resolve: (ok: boolean) => void };

function ConfirmDialog({ title, message, confirm, cancel, danger, resolve }: Open) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="confirm" aria-labelledby="confirm-title" aria-describedby={message ? 'confirm-text' : undefined}
    onCancel={e => { e.preventDefault(); resolve(false); }} onClick={e => { if (e.target === ref.current) resolve(false); }}>
    <div className="confirm-card">
      <span className={`confirm-icon${danger ? ' danger' : ''}`} aria-hidden="true">{danger ? <AlertTriangle size={30} /> : <HelpCircle size={30} />}</span>
      <h2 id="confirm-title">{title}</h2>
      {message && <p id="confirm-text">{message}</p>}
      <div className="confirm-actions">
        <button type="button" className="button secondary" autoFocus onClick={() => resolve(false)}>{cancel || t('Cancelar')}</button>
        <button type="button" className={`button ${danger ? 'danger' : 'primary'}`} onClick={() => resolve(true)}>{confirm}</button>
      </div>
    </div>
  </dialog>;
}

/** Aviso de confirmación moderno, centrado, en lugar del cuadro del navegador. `await ask({...})` devuelve true o false. */
export function useConfirm() {
  const [open, setOpen] = useState<Open | null>(null);
  const ask = useCallback((options: Options) => new Promise<boolean>(resolve => setOpen({ ...options, resolve: ok => { setOpen(null); resolve(ok); } })), []);
  return { ask, node: open ? <ConfirmDialog {...open} /> : null };
}
