'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { serviceAreas } from '@/lib/entre-hermanos/directory';
import { useLanguage } from '@/components/entre-hermanos/language-provider';

export const MAX_ZONES = 8;
export const splitZones = (value: string) => value.split(',').map(z => z.trim()).filter(Boolean);
export const joinZones = (zones: string[]) => zones.join(', ');

/** Varias zonas: se guardan juntas separadas por coma ("Bronx, Yonkers"). */
export function ZonePicker({ value, onChange, disabled, ariaProps, placeholder = 'Escribe otra zona…', addLabel = 'Agregar', removeLabel = 'Quitar' }: {
  value: string; onChange: (v: string) => void; disabled?: boolean; ariaProps?: Record<string, unknown>; placeholder?: string; addLabel?: string; removeLabel?: string;
}) {
  const { t } = useLanguage();
  const zones = splitZones(value);
  const [text, setText] = useState('');
  const has = (z: string) => zones.some(x => x.toLowerCase() === z.toLowerCase());
  const add = (raw: string) => {
    const next = splitZones(raw).filter(z => !has(z)).map(z => z.slice(0, 60));
    if (next.length) onChange(joinZones([...zones, ...next].slice(0, MAX_ZONES)));
    setText('');
  };
  const remove = (z: string) => onChange(joinZones(zones.filter(x => x !== z)));
  const toggle = (z: string) => (has(z) ? remove(zones.find(x => x.toLowerCase() === z.toLowerCase())!) : add(z));
  const full = zones.length >= MAX_ZONES;
  return (
    <div className="zone-picker">
      {zones.length > 0 && <ul className="zone-chips" aria-label={t('Zonas elegidas')}>{zones.map(z => <li key={z}><span>{z}</span>{!disabled && <button type="button" aria-label={`${removeLabel} ${z}`} onClick={() => remove(z)}><X size={14} /></button>}</li>)}</ul>}
      {!disabled && <>
        <div className="zone-add">
          <input value={text} maxLength={60} placeholder={placeholder} disabled={full} {...ariaProps}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); } }} />
          <button type="button" className="button secondary" disabled={full || !text.trim()} onClick={() => add(text)}><Plus size={18} aria-hidden />{addLabel}</button>
        </div>
        <div className="zone-suggest" role="group" aria-label={t('Zonas sugeridas')}>
          {serviceAreas.map(z => <button type="button" key={z} aria-pressed={has(z)} disabled={full && !has(z)} onClick={() => toggle(z)}>{z}</button>)}
        </div>
      </>}
      {/* Para que el formulario avise si no hay ninguna zona */}
      <input className="zone-required" tabIndex={-1} aria-hidden required value={zones.length ? 'ok' : ''} onChange={() => {}} />
    </div>
  );
}
