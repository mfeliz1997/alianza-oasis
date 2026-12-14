'use client';

import { NO_TIME } from '@/lib/posts';
import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WEEK = { es: ['D', 'L', 'M', 'M', 'J', 'V', 'S'], en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'] };
const QUICK_TIMES = ['10:00', '12:00'];
const label12 = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`; };

/** Calendario propio: elige el día tocando y la hora con atajos. value = "YYYY-MM-DDTHH:mm" */
export function DateTimePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t, locale } = useLanguage();
  const [open, setOpen] = useState(false);
  const selected = value ? new Date(value) : null;
  const [view, setView] = useState(() => { const d = selected || new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const time = value ? value.slice(11, 16) : NO_TIME;
  const timed = time !== NO_TIME;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const cells: (Date | null)[] = [...Array(first.getDay()).fill(null)];
  for (let d = 1; d <= new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate(); d++) cells.push(new Date(view.getFullYear(), view.getMonth(), d));
  const today = dayKey(new Date());
  const pickDay = (d: Date) => onChange(`${dayKey(d)}T${time}`);
  const pickTime = (t: string) => onChange(`${selected ? dayKey(selected) : today}T${t}`);
  const [hh, mm] = time.split(':').map(Number);
  const setParts = (h12: number, m: number, pm: boolean) => pickTime(`${pad((h12 % 12) + (pm ? 12 : 0))}:${pad(m)}`);

  return <div className="dp" ref={box}>
    <button type="button" className="dp-trigger" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      <CalendarDays size={20} />
      <span>{selected ? selected.toLocaleString(locale, { weekday: 'long', day: 'numeric', month: 'long' }) + (timed ? ' · ' + label12(time) : '') : t('Elegir día (la hora es opcional)')}</span>
    </button>
    {open && <div className="dp-panel" role="dialog" aria-label={t('Elegir fecha y hora')}>
      <div className="dp-head">
        <button type="button" aria-label={t('Mes anterior')} onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}><ChevronLeft size={20} /></button>
        <strong>{view.toLocaleString(locale, { month: 'long', year: 'numeric' })}</strong>
        <button type="button" aria-label={t('Mes siguiente')} onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}><ChevronRight size={20} /></button>
      </div>
      <div className="dp-grid dp-week">{WEEK[locale].map((w, i) => <span key={i}>{w}</span>)}</div>
      <div className="dp-grid">{cells.map((d, i) => d
        ? <button type="button" key={i} className={`dp-day${dayKey(d) === today ? ' today' : ''}${selected && dayKey(d) === dayKey(selected) ? ' selected' : ''}${dayKey(d) < today ? ' past' : ''}`} onClick={() => pickDay(d)}>{d.getDate()}</button>
        : <span key={i} />)}</div>
      <div className="dp-time">
        <div className="dp-quick"><button type="button" aria-pressed={!timed} onClick={() => pickTime(NO_TIME)}>{t('Sin hora')}</button>{QUICK_TIMES.map(q => <button type="button" key={q} aria-pressed={time === q} onClick={() => pickTime(q)}>{label12(q)}</button>)}<button type="button" aria-pressed={timed && !QUICK_TIMES.includes(time)} onClick={() => pickTime('19:00')}>{t('Otra hora')}</button></div>
        {timed && <div className="dp-selects">
          <select aria-label={t('Hora')} value={hh % 12 || 12} onChange={e => setParts(Number(e.target.value), mm, hh >= 12)}>{Array.from({ length: 12 }, (_, i) => i + 1).map(h => <option key={h} value={h}>{h}</option>)}</select>
          <span>:</span>
          <select aria-label={t('Minutos')} value={mm} onChange={e => setParts(hh % 12 || 12, Number(e.target.value), hh >= 12)}>{[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map(m => <option key={m} value={m}>{pad(m)}</option>)}</select>
          <div className="dp-ampm"><button type="button" aria-pressed={hh < 12} onClick={() => setParts(hh % 12 || 12, mm, false)}>AM</button><button type="button" aria-pressed={hh >= 12} onClick={() => setParts(hh % 12 || 12, mm, true)}>PM</button></div>
        </div>}
      </div>
      <button type="button" className="button primary dp-done" onClick={() => setOpen(false)} disabled={!selected}>{t('Listo')}</button>
    </div>}
  </div>;
}

export type Range = { preset: '7' | '30' | 'all' | 'custom'; from: string; to: string };
export const defaultRange: Range = { preset: '30', from: '', to: '' };

export function inRange(iso: string, r: Range) {
  const t = new Date(iso).getTime();
  if (r.preset === 'all') return true;
  if (r.preset === 'custom') {
    const from = r.from ? new Date(`${r.from}T00:00:00`).getTime() : -Infinity;
    const to = r.to ? new Date(`${r.to}T23:59:59.999`).getTime() : Infinity;
    return t >= from && t <= to;
  }
  return t >= Date.now() - Number(r.preset) * 864e5;
}

/** Filtro por fecha: últimos 7 días, 30 días, todo o un rango propio. */
export function DateRangeFilter({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const { t } = useLanguage();
  const chips: [Range['preset'], string][] = [['7', t('Últimos 7 días')], ['30', t('Últimos 30 días')], ['all', t('Todo')], ['custom', t('Elegir fechas')]];
  return <div className="range-filter">
    <div className="seg" role="group" aria-label={t('Filtrar por fecha')}>{chips.map(([k, l]) => <button type="button" key={k} aria-pressed={value.preset === k} onClick={() => onChange({ ...value, preset: k })}>{t(l)}</button>)}</div>
    {value.preset === 'custom' && <div className="range-custom">
      <label className="field">{t('Desde')}<input type="date" value={value.from} max={value.to || undefined} onChange={e => onChange({ ...value, from: e.target.value })} /></label>
      <label className="field">{t('Hasta')}<input type="date" value={value.to} min={value.from || undefined} onChange={e => onChange({ ...value, to: e.target.value })} /></label>
    </div>}
  </div>;
}
