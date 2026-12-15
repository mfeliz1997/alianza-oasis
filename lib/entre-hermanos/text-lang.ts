import type { Lang } from './directory';

/** Idioma en el que la persona escribe su publicación: solo uno, o los dos. */
export type TextMode = Lang | 'both';
export type Bilingual = { lang?: Lang; title: string; description: string; titleAlt?: string; descriptionAlt?: string };
type Pair = { title: string; description: string };

export const modeOf = (x: Bilingual): TextMode => (x.titleAlt && x.descriptionAlt ? 'both' : x.lang === 'en' ? 'en' : 'es');

/** Textos por idioma, para llenar el formulario. */
export function slots(x: Bilingual): { es: Pair; en: Pair } {
  const main = { title: x.title, description: x.description };
  const alt = { title: x.titleAlt || '', description: x.descriptionAlt || '' };
  return x.lang === 'en' ? { en: main, es: alt } : { es: main, en: alt };
}

/** Lo que se guarda: el texto principal y, si escribió en los dos idiomas, el otro idioma como alternativo. */
export function pack(mode: TextMode, es: Pair, en: Pair): Required<Bilingual> {
  if (mode === 'en') return { lang: 'en', title: en.title.trim(), description: en.description.trim(), titleAlt: '', descriptionAlt: '' };
  if (mode === 'es') return { lang: 'es', title: es.title.trim(), description: es.description.trim(), titleAlt: '', descriptionAlt: '' };
  return { lang: 'es', title: es.title.trim(), description: es.description.trim(), titleAlt: en.title.trim(), descriptionAlt: en.description.trim() };
}

/** Texto que ve cada persona: en su idioma si existe; si no, el original con una nota de en qué idioma está escrito. */
export function pick(x: Bilingual, viewer: Lang): { title: string; description: string; written: Lang; foreign: boolean } {
  const main = x.lang || 'es';
  if (main === viewer) return { title: x.title, description: x.description, written: main, foreign: false };
  if (x.titleAlt && x.descriptionAlt) return { title: x.titleAlt, description: x.descriptionAlt, written: viewer, foreign: false };
  return { title: x.title, description: x.description, written: main, foreign: true };
}
