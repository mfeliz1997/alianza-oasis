'use client';
import { useState } from 'react';
import { initials } from '@/lib/entre-hermanos/directory';
import { Lightbox } from '@/components/entre-hermanos/lightbox';
import { useLanguage } from '@/components/entre-hermanos/language-provider';

/** Foto redonda de una persona. Si tiene foto, al tocarla se ve en grande con su nombre. */
export function AvatarButton({ name, src, size = 56, detail }: { name: string; src?: string | null; size?: number; detail?: string }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  if (!src) return <span className="avatar" style={{ width: size, height: size }} aria-hidden="true">{initials(name)}</span>;
  return <>
    <button type="button" className="avatar avatar-btn" style={{ width: size, height: size }} aria-label={t('Ver foto de {name}', { name })} onClick={() => setOpen(true)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" />
    </button>
    {open && <Lightbox photos={[src]} caption={name} detail={detail} alt={name} close={() => setOpen(false)} />}
  </>;
}
