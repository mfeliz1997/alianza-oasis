'use client';

import { useLive } from '@/lib/use-live';
import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { normalize, normalizePhone, formatPhone } from '@/lib/entre-hermanos/directory';
import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { carTypes, type ChurchPerson } from '@/components/entre-hermanos/church-people';

type Visit = { id: string; person_id: string; spot: string };
const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD en la hora local
const empty = { name: '', phone: '', car_type: '', car_make: '', car_model: '', car_plate: '', spot: '' };

/** El visitante queda guardado con su auto; el número de parqueo vale solo para el día elegido. */
export function VisitorParking({ people, reload }: { people: ChurchPerson[]; reload: () => Promise<void> }) {
  const { t } = useLanguage();
  const [date, setDate] = useState(today);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [personId, setPersonId] = useState('');
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!supabase || !date) return;
    const { data, error: err } = await supabase.from('eh_parking_visits').select('id,person_id,spot').eq('church_id', churchId).eq('visit_date', date);
    if (err) { setError('No pudimos cargar los parqueos.'); return; }
    setVisits((data || []) as Visit[]);
  }, [date]);
  useEffect(() => { void load(); }, [load]);
  useLive(load);

  const visitors = people.filter(p => p.status === 'visitor');
  const person = (id: string) => people.find(p => p.id === id);
  const field = (key: keyof typeof empty) => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value }) });
  const choose = (id: string) => {
    const p = person(id);
    setPersonId(id); setError(''); setMessage('');
    setForm(p ? { name: p.name, phone: formatPhone(p.phone), car_type: p.car_type || '', car_make: p.car_make || '', car_model: p.car_model || '', car_plate: p.car_plate || '', spot: visits.find(v => v.person_id === id)?.spot || '' } : empty);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || busy) return;
    setError(''); setMessage('');
    const phone = normalizePhone(form.phone);
    const spot = form.spot.trim().toUpperCase();
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) { setError('El teléfono es obligatorio. Para EE. UU. escribe los 10 dígitos.'); return; }
    // Si ya había venido, se usa su ficha aunque no la hayan elegido en la lista.
    const known = person(personId) || visitors.find(p => p.phone === phone && normalize(p.name) === normalize(form.name));
    const owner = people.find(p => p.status !== 'visitor' && p.parking_spot === spot);
    if (owner) { setError(t('Ese parqueo es fijo de {name}.', { name: owner.name })); return; }
    const taken = visits.find(v => v.spot === spot && v.person_id !== known?.id);
    if (taken) { setError(t('Ese parqueo ya lo tiene {name} ese día.', { name: person(taken.person_id)?.name || '' })); return; }
    setBusy(true);
    const { spot: _spot, ...details } = form;
    const { data: id, error: err } = await supabase.rpc('eh_save_person', { p_church: churchId, p_person: { ...known, ...details, id: known?.id || null, user_id: null, phone, status: 'visitor' } });
    if (err) { setBusy(false); setError(err.message || 'No se pudo guardar.'); return; }
    const { error: visitErr } = await supabase.rpc('eh_set_visit', { p_church: churchId, p_person: id, p_date: date, p_spot: spot });
    await reload(); await load();
    setBusy(false);
    if (visitErr) { setPersonId(id as string); setError(visitErr.message || 'No se pudo guardar.'); return; }
    setPersonId(''); setForm(empty); setMessage('Parqueo guardado.');
  };

  const remove = async (id: string) => {
    if (!supabase) return;
    const { error: err } = await supabase.rpc('eh_remove_visit', { p_id: id });
    if (err) setError(err.message || 'No se pudo eliminar.'); else await load();
  };

  const sorted = [...visits].sort((a, b) => a.spot.localeCompare(b.spot, 'es', { numeric: true }));
  const car = (p?: ChurchPerson) => [p?.car_type && t(p.car_type), p?.car_make, p?.car_model, p?.car_plate].filter(Boolean).join(' · ') || t('Sin datos del auto');

  return <>
    <p>{t('El visitante queda guardado; el número de parqueo vale solo para ese día.')}</p>
    <label className="field">{t('Día')}<input type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>
    <form className="visit-form" onSubmit={save}>
      <h3>{t('Registrar visitante')}</h3>
      {error && <p className="form-error" role="alert">{t(error)}</p>}{message && <p className="notice" role="status">{t(message)}</p>}
      {visitors.length > 0 && <label className="field">{t('¿Ya vino antes?')}<select value={personId} onChange={e => choose(e.target.value)}><option value="">{t('No, es nuevo')}</option>{visitors.map(p => <option key={p.id} value={p.id}>{p.name}{p.car_plate ? ` · ${p.car_plate}` : ''}</option>)}</select></label>}
      <div className="filter-row">
        <label className="field">{t('Número de parqueo')}<input required maxLength={10} autoComplete="off" {...field('spot')} /></label>
        <label className="field">{t('Nombre')}<input required minLength={2} maxLength={80} autoComplete="off" {...field('name')} /></label>
        <label className="field">{t('Teléfono')}<input required type="tel" inputMode="tel" maxLength={30} autoComplete="off" {...field('phone')} placeholder="914-555-0123" onChange={e => setForm({ ...form, phone: formatPhone(e.target.value) })} /></label>
      </div>
      <div className="filter-row">
        <label className="field">{t('Tipo de auto')}<select {...field('car_type')}><option value="">—</option>{carTypes.map(c => <option key={c} value={c}>{t(c)}</option>)}</select></label>
        <label className="field">{t('Marca')}<input maxLength={40} {...field('car_make')} /></label>
        <label className="field">{t('Modelo')}<input maxLength={40} {...field('car_model')} /></label>
        <label className="field">{t('Placa')}<input maxLength={15} autoCapitalize="characters" autoComplete="off" {...field('car_plate')} /></label>
      </div>
      <button className="button primary" disabled={busy || !date}>{busy ? t('Guardando…') : t('Guardar parqueo')}</button>
    </form>
    <h3>{t('Parqueos de ese día ({n})', { n: visits.length })}</h3>
    <ul className="roster">{sorted.map(v => { const p = person(v.person_id); return <li key={v.id}>
      <button type="button" className="roster-main" onClick={() => choose(v.person_id)}>
        <span className="spot">{v.spot}</span>
        <span className="roster-name"><strong>{p?.name}</strong><small>{car(p)}</small><small>{formatPhone(p?.phone)}</small></span>
      </button>
      <span className="roster-actions"><button type="button" className="button secondary" aria-label={t('Quitar parqueo de {name}', { name: p?.name || '' })} onClick={() => void remove(v.id)}><X size={18} aria-hidden />{t('Quitar parqueo')}</button></span>
    </li>; })}</ul>
    {visits.length === 0 && <p>{t('Nadie tiene parqueo de visitante ese día.')}</p>}
  </>;
}
