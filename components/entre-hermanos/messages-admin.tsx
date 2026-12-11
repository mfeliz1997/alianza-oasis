'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { DateRangeFilter, defaultRange, inRange, type Range } from '@/components/entre-hermanos/date-picker';

type Message = { id: string; name: string; email: string; message: string; handled: boolean; created_at: string };

// Mensajes que llegan desde el formulario de Contacto del sitio.
export function MessagesAdmin({ canEdit }: { canEdit: boolean }) {
  const [items, setItems] = useState<Message[]>([]);
  const [error, setError] = useState('');
  const [range, setRange] = useState<Range>(defaultRange);
  const [onlyNew, setOnlyNew] = useState(false);
  const [query, setQuery] = useState('');
  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase.from('eh_contact_messages').select('*').eq('church_id', churchId).order('created_at', { ascending: false }).limit(100);
    if (err) { setError('No pudimos cargar los mensajes.'); return; }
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
  return <section className="admin-card"><h2>Mensajes de contacto{pending ? ` (${pending} nuevos)` : ''}</h2>
    <p>Lo que la gente escribe en la página de Contacto aparece aquí.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <DateRangeFilter value={range} onChange={setRange} />
    <div className="filter-row"><div className="seg" role="group" aria-label="Estado"><button type="button" aria-pressed={!onlyNew} onClick={() => setOnlyNew(false)}>Todos</button><button type="button" aria-pressed={onlyNew} onClick={() => setOnlyNew(true)}>Solo nuevos</button></div>
      <label className="field">Buscar<input type="search" placeholder="Nombre, correo o texto" value={query} onChange={e => setQuery(e.target.value)} /></label></div>
    <div className="people-list">{shown.map(m => <article className="person-row" key={m.id} style={m.handled ? { opacity: .6 } : undefined}>
      <div className="person-info"><strong>{m.name}</strong><span>{m.email} · {new Date(m.created_at).toLocaleString('es')}</span><span style={{ color: 'var(--ink)', whiteSpace: 'pre-line' }}>{m.message}</span></div>
      <div className="person-actions"><a className="button secondary" href={`mailto:${m.email}?subject=${encodeURIComponent('Re: tu mensaje a Iglesia Alianza Oasis')}`}>Responder</a>
        {canEdit && <button className="button secondary" onClick={() => void mark(m.id, !m.handled)}>{m.handled ? 'Marcar como nuevo' : 'Marcar como atendido'}</button>}</div>
    </article>)}
      {shown.length === 0 && <p>No hay mensajes en este período.</p>}</div>
  </section>;
}
