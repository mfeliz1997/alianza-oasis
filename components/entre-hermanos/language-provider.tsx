'use client';
import { createContext, useContext } from 'react';
import { useLocale } from '@/components/providers/LocaleProvider';
import { translate, type Locale } from '@/lib/entre-hermanos/i18n';

// El idioma lo decide el selector ES/EN del sitio de la iglesia.
const LanguageContext = createContext({ locale: 'es' as Locale, t: (text: string, values?: Record<string, string | number>) => translate('es', text, values) });
export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const { locale } = useLocale();
  return <LanguageContext.Provider value={{ locale, t: (text, values) => translate(locale, text, values) }}>{children}</LanguageContext.Provider>;
}
export const useLanguage = () => useContext(LanguageContext);
