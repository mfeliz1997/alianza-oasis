import type { Metadata } from 'next';
import '../entre-hermanos/eh.css';
import { getServerLocale } from '@/lib/i18n/get-locale';
import { LanguageProvider } from '@/components/entre-hermanos/language-provider';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  return { title: locale === 'en' ? 'Administration' : 'Administración', robots: { index: false, follow: false } };
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="eh-app"><LanguageProvider>{children}</LanguageProvider></div>;
}
