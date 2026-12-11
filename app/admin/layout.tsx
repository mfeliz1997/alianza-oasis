import type { Metadata } from 'next';
import '../entre-hermanos/eh.css';
import { LanguageProvider } from '@/components/entre-hermanos/language-provider';

export const metadata: Metadata = {
  title: 'Administración',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="eh-app"><LanguageProvider>{children}</LanguageProvider></div>;
}
