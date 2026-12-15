'use client';

import { useLanguage } from '@/components/entre-hermanos/language-provider';
import type { TextMode } from '@/lib/entre-hermanos/text-lang';

type Pair = { title: string; description: string };
type Errs = { title?: string; description?: string };

const options: { id: TextMode; label: string }[] = [{ id: 'es', label: 'Español' }, { id: 'en', label: 'English' }, { id: 'both', label: 'Los dos' }];

/** Elegir en qué idioma se escribe: español, inglés o los dos. */
export function LangChoice({ mode, onChange }: { mode: TextMode; onChange: (m: TextMode) => void }) {
  const { t } = useLanguage();
  return <fieldset className="field lang-field text-lang"><legend>{t('¿En qué idioma escribes?')}</legend>
    <div className="lang-options" role="radiogroup">{options.map(o => <button type="button" key={o.id} role="radio" aria-checked={mode === o.id} className={mode === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>{o.id === 'both' ? t('Los dos') : o.label}</button>)}</div>
    <small>{t('Quien lea tu publicación la verá en su idioma si escribes en los dos. Si escribes en uno solo, se muestra tal cual.')}</small>
  </fieldset>;
}

function Block({ lang, value, onChange, errors, titleLabel, descLabel, placeholder, hint, titleMax, descMax, heading }: {
  lang: 'es' | 'en'; value: Pair; onChange: (v: Pair) => void; errors?: Errs; titleLabel: string; descLabel: string; placeholder: string; hint?: string; titleMax: number; descMax: number; heading?: string;
}) {
  const { t } = useLanguage();
  const id = `${lang}-${titleLabel}`.replace(/\W/g, '');
  return <div className="lang-block" lang={lang}>
    {heading && <h4 className="lang-tag">{heading}</h4>}
    <label className="field">{titleLabel} *<input maxLength={titleMax} placeholder={placeholder} value={value.title} onChange={e => onChange({ ...value, title: e.target.value })} aria-invalid={!!errors?.title} aria-describedby={errors?.title ? `${id}-t` : undefined} />{errors?.title && <span id={`${id}-t`} className="field-error">{t(errors.title)}</span>}</label>
    <label className="field">{descLabel} *<textarea rows={4} maxLength={descMax} value={value.description} onChange={e => onChange({ ...value, description: e.target.value })} aria-invalid={!!errors?.description} aria-describedby={errors?.description ? `${id}-d` : undefined} />{hint && <small>{hint}</small>}{errors?.description && <span id={`${id}-d`} className="field-error">{t(errors.description)}</span>}</label>
  </div>;
}

/** Campos de título y descripción según el idioma elegido (uno o los dos). */
export function TextFields({ mode, es, en, setEs, setEn, errEs, errEn, ...labels }: {
  mode: TextMode; es: Pair; en: Pair; setEs: (v: Pair) => void; setEn: (v: Pair) => void; errEs?: Errs; errEn?: Errs;
  titleLabel: string; descLabel: string; placeholder: string; hint?: string; titleMax: number; descMax: number;
}) {
  return <>
    {mode !== 'en' && <Block lang="es" value={es} onChange={setEs} errors={errEs} heading={mode === 'both' ? 'Español' : undefined} {...labels} />}
    {mode !== 'es' && <Block lang="en" value={en} onChange={setEn} errors={errEn} heading={mode === 'both' ? 'English' : undefined} {...labels} />}
  </>;
}
