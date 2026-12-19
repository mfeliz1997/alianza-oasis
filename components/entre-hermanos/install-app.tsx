'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { Modal } from '@/components/entre-hermanos/modal';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

// El navegador avisa una sola vez y puede hacerlo antes de entrar al panel: se guarda aquí.
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => {
    // Solo en /admin y en Entre Hermanos; en el resto del sitio no se toca.
    if (!/^\/(admin|entre-hermanos|fellowship)/.test(window.location.pathname)) return;
    e.preventDefault(); deferred = e as InstallEvent; listeners.forEach(f => f());
  });
}

/** Botón para instalar el panel como app. No sale si ya está instalada o el navegador no lo permite. */
export function InstallApp({ banner = false, title }: { banner?: boolean; title?: string }) {
  const { t } = useLanguage();
  const [ready, setReady] = useState(false);
  const [ios, setIos] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches) return;
    // iPhone y iPad no tienen aviso de instalación: se explican los pasos.
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    const update = () => setReady(!!deferred);
    update(); listeners.add(update);
    return () => { listeners.delete(update); };
  }, []);

  const install = async () => {
    if (!deferred) { setHelp(true); return; }
    const event = deferred;
    deferred = null; setReady(false); // cada aviso solo se puede usar una vez
    await event.prompt();
  };

  if (!ready && !ios) return null;
  return <>
    {banner
      ? <div className="install-banner"><span className="install-icon" aria-hidden="true"><Download size={24} /></span><p><strong>{title || t('Instala la app')}</strong></p><button type="button" className="button primary" onClick={() => void install()}>{t('Instalar app')}</button></div>
      : <button type="button" className="button secondary" onClick={() => void install()}><Download size={18} aria-hidden />{t('Instalar app')}</button>}
    {help && <Modal title={t('Instalar app')} close={() => setHelp(false)}>
      <p>{t('Toca el botón Compartir del navegador y elige «Agregar a inicio».')}</p>
    </Modal>}
  </>;
}
