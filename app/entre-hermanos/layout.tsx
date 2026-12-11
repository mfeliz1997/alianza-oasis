import type { Metadata } from 'next';
import './eh.css';
import { LanguageProvider } from '@/components/entre-hermanos/language-provider';

export const metadata: Metadata = {
  title: 'Entre Hermanos',
  description: 'Servicios y talentos de la comunidad de Alianza Oasis.',
  robots: { index: false, follow: false },
};

export default function EntreHermanosLayout({ children }: { children: React.ReactNode }) {
  return <div className="eh-app"><LanguageProvider>{children}</LanguageProvider></div>;
}
