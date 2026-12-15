'use client';

import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Modal } from '@/components/entre-hermanos/modal';
import { useLanguage } from '@/components/entre-hermanos/language-provider';

const CURRENT = process.env.NEXT_PUBLIC_BUILD_ID || 'dev';

/** Avisa en el centro de la pantalla cuando hay una versión nueva de la app, con un botón para actualizar. */
export function UpdatePrompt() {
  const { t } = useLanguage();
  const [fresh, setFresh] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (CURRENT === 'dev') return;
    let stop = false;
    const check = async () => {
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        const { id } = await res.json() as { id?: string };
        if (!stop && id && id !== CURRENT) setFresh(true);
      } catch { /* sin conexión: se intenta después */ }
    };
    const visible = () => { if (document.visibilityState === 'visible') void check(); };
    void check();
    const timer = setInterval(check, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', visible);
    return () => { stop = true; clearInterval(timer); document.removeEventListener('visibilitychange', visible); window.removeEventListener('focus', visible); };
  }, []);
  if (!fresh || dismissed) return null;
  return <Modal title={t('Hay una versión nueva')} close={() => setDismissed(true)}>
    <div className="update-box">
      <span className="update-icon" aria-hidden="true"><RefreshCw size={40} /></span>
      <p>{t('Actualiza para ver las mejoras. Solo toma un segundo.')}</p>
      <button type="button" className="button primary big" autoFocus onClick={() => window.location.reload()}><RefreshCw size={22} />{t('Actualizar ahora')}</button>
      <button type="button" className="text-button" onClick={() => setDismissed(true)}>{t('Después')}</button>
    </div>
  </Modal>;
}
