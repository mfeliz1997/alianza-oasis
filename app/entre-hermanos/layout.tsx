import type { Metadata } from 'next';
import './eh.css';
import { getServerLocale } from '@/lib/i18n/get-locale';
import { UpdatePrompt } from '@/components/entre-hermanos/update-prompt';
import { LanguageProvider } from '@/components/entre-hermanos/language-provider';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  return {
    title: locale === 'en' ? 'Fellowship' : 'Entre Hermanos',
    description: locale === 'en' ? 'Services and talents of the Alianza Oasis community.' : 'Servicios y talentos de la comunidad de Alianza Oasis.',
    robots: { index: false, follow: false },
  };
}

export default function EntreHermanosLayout({ children }: { children: React.ReactNode }) {
  return <div className="eh-app"><LanguageProvider>{children}<UpdatePrompt /></LanguageProvider></div>;
}
