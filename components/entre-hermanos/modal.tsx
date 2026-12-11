'use client';
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '@/components/entre-hermanos/language-provider';

export function Modal({ title, children, close, wide }: { title: string; children: React.ReactNode; close: () => void; wide?: boolean }) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.showModal();
    return () => { ref.current?.close(); document.body.style.overflow = overflow; };
  }, []);
  return <dialog ref={ref} className={wide ? 'modal wide' : 'modal'} aria-labelledby="modal-title" onCancel={e => { e.preventDefault(); close(); }}>
    <div className="modal-heading"><h2 id="modal-title">{title}</h2><button type="button" className="button secondary" onClick={close}><X size={18} />{t('Cerrar')}</button></div>
    {children}
  </dialog>;
}
