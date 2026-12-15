import type { Metadata } from 'next';
import '../entre-hermanos/eh.css';
import { getServerLocale } from '@/lib/i18n/get-locale';
import { PasswordRecovery } from '@/components/entre-hermanos/password';
import { UpdatePrompt } from '@/components/entre-hermanos/update-prompt';
import { LanguageProvider } from '@/components/entre-hermanos/language-provider';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  return {
    title: locale === 'en' ? 'Administration · Fellowship' : 'Administración · Entre Hermanos',
    robots: { index: false, follow: false },
    // App instalable: el manifiesto solo se enlaza aquí, así el resto del sitio no lo ofrece.
    manifest: '/admin/manifest.webmanifest',
    appleWebApp: { capable: true, title: locale === 'en' ? 'Fellowship Admin' : 'Entre Hermanos' },
  };
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="eh-app"><LanguageProvider>{children}<PasswordRecovery /><UpdatePrompt /></LanguageProvider></div>;
}
