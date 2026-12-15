'use client';

import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { Fold } from '@/components/entre-hermanos/fold';
import { useCallback, useEffect, useState } from 'react';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { DateRangeFilter, defaultRange, inRange, type Range } from '@/components/entre-hermanos/date-picker';

type Message = { id: string; name: string; email: string; message: string; handled: boolean; created_at: string };

// Mensajes que llegan desde el formulario de Contacto del sitio.
export function MessagesAdmin({ canEdit }: { canEdit: boolean }) {
  const { t, locale } = useLanguage();
  const [items, setItems] = useState<Message[]>([]);
  const [error, setError] = useState('');
  const [range, setRange] = useState<Range>(defaultRange);
  const [onlyNew, setOnlyNew] = useState(false);
  const [query, setQuery] = useState('');
  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase.from('eh_contact_messages').select('*').eq('church_id', churchId).order('created_at', { ascending: false }).limit(100);
    if (err) { setError(t('No pudimos cargar los mensajes.')); return; }
    setItems(data as Message[]);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const mark = async (id: string, handled: boolean) => {
    if (!supabase) return;
    const { error: err } = await supabase.rpc('eh_mark_message', { p_id: id, p_handled: handled });
    if (err) setError(err.message); else await load();
  };
  const pending = items.filter(m => !m.handled).length;
  const shown = items.filter(m => inRange(m.created_at, range) && (!onlyNew || !m.handled) && (!query.trim() || `${m.name} ${m.email} ${m.message}`.toLowerCase().includes(query.trim().toLowerCase())));
  return <Fold title={t(pending ? 'Mensajes de contacto ({n} nuevos)' : 'Mensajes de contacto', { n: pending })}>
    <p>{t('Lo que la gente escribe en la página de Contacto aparece aquí.')}</p>
    {error && <p className="form-error" role="alert">{t(error)}</p>}
    <DateRangeFilter value={range} onChange={setRange} />
    <div className="filter-row"><div className="seg" role="group" aria-label={t('Estado')}><button type="button" aria-pressed={!onlyNew} onClick={() => setOnlyNew(false)}>{t('Todos')}</button><button type="button" aria-pressed={onlyNew} onClick={() => setOnlyNew(true)}>{t('Solo nuevos')}</button></div>
      <label className="field">{t('Buscar')}<input type="search" placeholder={t('Nombre, correo o texto')} value={query} onChange={e => setQuery(e.target.value)} /></label></div>
    <div className="people-list">{shown.map(m => <article className="person-row" key={m.id} style={m.handled ? { opacity: .6 } : undefined}>
      <div className="person-info"><strong>{m.name}</strong><span>{m.email} · {new Date(m.created_at).toLocaleString(locale)}</span><span style={{ color: 'var(--ink)', whiteSpace: 'pre-line' }}>{m.message}</span></div>
      <div className="person-actions"><a className="button secondary" href={`mailto:${m.email}?subject=${encodeURIComponent(t('Re: tu mensaje a Iglesia Alianza Oasis'))}`}>{t('Responder')}</a>
        {canEdit && <button className="button secondary" onClick={() => void mark(m.id, !m.handled)}>{m.handled ? t('Marcar como nuevo') : t('Marcar como atendido')}</button>}</div>
    </article>)}
      {shown.length === 0 && <p>{t('No hay mensajes en este período.')}</p>}</div>
  </Fold>;
}
