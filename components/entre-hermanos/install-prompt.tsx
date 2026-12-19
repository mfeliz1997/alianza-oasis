'use client';

import { InstallApp } from '@/components/entre-hermanos/install-app';
import { useLanguage } from '@/components/entre-hermanos/language-provider';

/** Invita a instalar Entre Hermanos desde la primera visita, para abrirlo como una app. */
export function InstallPrompt() {
  const { t } = useLanguage();
  return <div className="install-top"><InstallApp banner title={t('Instala la app de Alianza Oasis')} /></div>;
}
