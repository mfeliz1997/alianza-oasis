'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Globe2, ImagePlus, Link2, Lock, Megaphone, Users, X } from 'lucide-react';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { shrinkImage } from '@/lib/entre-hermanos/image';
import { isPast } from '@/lib/posts';
import { usePhotoCropper } from '@/components/entre-hermanos/photo-cropper';
import { Modal } from '@/components/entre-hermanos/modal';
import { DateRangeFilter, DateTimePicker, defaultRange, inRange, type Range } from '@/components/entre-hermanos/date-picker';

export type Post = {
  id: string; kind: 'announcement' | 'event'; slug: string; title: string; description: string; photos: string[];
  starts_at: string | null; location: string | null; visibility: 'public' | 'members' | 'link';
  rsvp_enabled: boolean; capacity: number | null; max_per_person?: number; published: boolean; created_at: string;
  title_en?: string | null; description_en?: string | null; photos_en?: string[] | null; starts_at_en?: string | null; location_en?: string | null;
};
type Rsvp = { post_id: string; name: string; phone: string; guests: number; created_at: string };

const visibilityNames = { public: 'Todos (página principal)', members: 'Solo miembros de Entre Hermanos', link: 'Solo con el enlace' } as const;
const visibilityCards = [
  { v: 'public', icon: Globe2, title: 'Todos', text: 'Sale en la página principal para cualquiera que entre.' },
  { v: 'members', icon: Lock, title: 'Solo miembros', text: 'Lo ve quien ya entró a Entre Hermanos con su código.' },
  { v: 'link', icon: Link2, title: 'Solo con el enlace', text: 'No sale en la página; lo ve quien reciba el enlace.' },
] as const;
const toLocalInput = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const postLink = (slug: string) => `${window.location.origin}/eventos/${slug}`;
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString('es', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : 'Sin fecha';
const whenShort = (iso: string) => new Date(iso).toLocaleString('es', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return <button type="button" role="switch" aria-checked={checked} className="switch-row" onClick={() => onChange(!checked)}>
    <span><strong>{label}</strong>{hint && <small>{hint}</small>}</span><span className="switch" aria-hidden><i /></span></button>;
}

function PostForm({ post, close, saved }: { post: Post | null; close: () => void; saved: () => Promise<void> }) {
  const [kind, setKind] = useState<Post['kind']>(post?.kind || 'event');
  const [title, setTitle] = useState(post?.title || '');
  const [description, setDescription] = useState(post?.description || '');
  const [photos, setPhotos] = useState<string[]>(post?.photos || []);
  const [startsAt, setStartsAt] = useState(toLocalInput(post?.starts_at || null));
  const [location, setLocation] = useState(post?.location || '');
  const [visibility, setVisibility] = useState<Post['visibility']>(post?.visibility || 'public');
  const [rsvp, setRsvp] = useState(post?.rsvp_enabled || false);
  const [capacity, setCapacity] = useState(post?.capacity ? String(post.capacity) : '');
  const [maxPer, setMaxPer] = useState(String(post?.max_per_person ?? 10));
  const [published, setPublished] = useState(post?.published ?? true);
  const [notify, setNotify] = useState(true);
  const [lang, setLang] = useState<'es' | 'en'>('es');
  const [titleEn, setTitleEn] = useState(post?.title_en || '');
  const [descriptionEn, setDescriptionEn] = useState(post?.description_en || '');
  const [photosEn, setPhotosEn] = useState<string[]>(post?.photos_en || []);
  const [startsAtEn, setStartsAtEn] = useState(toLocalInput(post?.starts_at_en || null));
  const [locationEn, setLocationEn] = useState(post?.location_en || '');
  const [uploading, setUploading] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cropper = usePhotoCropper();

  const en = lang === 'en';
  const shownPhotos = en ? photosEn : photos;
  const setShownPhotos = en ? setPhotosEn : setPhotos;

  const upload = async (files: FileList | File[] | null) => {
    if (!files || !supabase) return;
    const list = Array.from(files).filter(f => f.type.startsWith('image/')).slice(0, 10 - shownPhotos.length);
    if (!list.length) return;
    setError(''); setUploading(n => n + list.length);
    for (const file of list) {
      try {
        const cropped = await cropper.ask(file);
        if (!cropped) continue;
        const path = `${churchId}/${crypto.randomUUID()}.jpg`;
        const { error: up } = await supabase.storage.from('eh-events').upload(path, await shrinkImage(cropped), { contentType: 'image/jpeg' });
        if (up) throw new Error('No se pudo subir una foto.');
        const url = supabase.storage.from('eh-events').getPublicUrl(path).data.publicUrl;
        setShownPhotos(p => [...p, url]);
      } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo subir la foto.'); }
      finally { setUploading(n => n - 1); }
    }
  };
  const move = (i: number, to: number) => setShownPhotos(p => { const a = [...p]; const [x] = a.splice(i, 1); a.splice(to, 0, x); return a; });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    // La otra pestaña no está en pantalla, así que se valida aquí.
    if (title.trim().length < 3 || !description.trim()) { setLang('es'); setError('Escribe el título y la descripción en español.'); return; }
    if (titleEn.trim() && titleEn.trim().length < 3) { setLang('en'); setError('El título en inglés necesita al menos 3 letras.'); return; }
    if (kind === 'event' && !startsAt) { setLang('es'); setError('Elige el día y la hora del evento.'); return; }
    setBusy(true); setError('');
    const { data: savedId, error: err } = await supabase.rpc('eh_save_post', { p_church: churchId, p_post: {
      id: post?.id || null, kind, title, description, photos, location, visibility, published,
      starts_at: startsAt ? new Date(startsAt).toISOString() : null,
      title_en: titleEn, description_en: descriptionEn, photos_en: photosEn, location_en: locationEn,
      starts_at_en: startsAtEn ? new Date(startsAtEn).toISOString() : null,
      rsvp_enabled: kind === 'event' && rsvp, capacity: kind === 'event' && rsvp && capacity ? Number(capacity) : null, max_per_person: Number(maxPer),
    } });
    setBusy(false);
    if (err) { setError(err.message || 'No se pudo guardar.'); return; }
    // Aviso por notificación solo al crear, si está publicado y es para todos.
    if (!post && notify && published && visibility === 'public' && savedId) {
      try { await supabase.functions.invoke('push-send', { body: { post_id: savedId } }); } catch { /* el aviso es opcional */ }
    }
    await saved(); close();
  };

  return <Modal title={post ? 'Editar publicación' : 'Nueva publicación'} close={close} wide>
    {cropper.node}
    <form onSubmit={save} className="post-form">
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="seg big" role="group" aria-label="Tipo de publicación">
        <button type="button" aria-pressed={kind === 'event'} onClick={() => setKind('event')}><CalendarDays size={18} />Evento</button>
        <button type="button" aria-pressed={kind === 'announcement'} onClick={() => setKind('announcement')}><Megaphone size={18} />Anuncio</button>
      </div>

      <div className="seg big" role="group" aria-label="Idioma de la publicación">
        <button type="button" aria-pressed={!en} disabled={uploading > 0} onClick={() => setLang('es')}>Español</button>
        <button type="button" aria-pressed={en} disabled={uploading > 0} onClick={() => setLang('en')}>English (opcional){titleEn || photosEn.length ? ' ✓' : ''}</button>
      </div>
      {en && <p className="notice">Lo que dejes vacío aquí se muestra con la versión en español.</p>}

      <label className="field">{en ? 'Title' : 'Título'}<input key={`t-${lang}`} maxLength={120} value={en ? titleEn : title} onChange={e => (en ? setTitleEn : setTitle)(e.target.value)} placeholder={en ? (title || 'E.g. Family dinner') : kind === 'event' ? 'Ej. Cena de hermanos' : 'Ej. Nueva clase de inglés'} /></label>
      <label className="field">{en ? 'Description' : 'Descripción'}<textarea key={`d-${lang}`} rows={4} maxLength={2000} value={en ? descriptionEn : description} onChange={e => (en ? setDescriptionEn : setDescription)(e.target.value)} /></label>

      <div className="field">{en ? 'Fotos en inglés' : 'Fotos'}
        <div className={`dropzone${dragging ? ' over' : ''}`}
          onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); void upload(e.dataTransfer.files); }}>
          <ImagePlus size={30} aria-hidden />
          <p><strong>Arrastra tus fotos aquí</strong><br />o toca para elegirlas · hasta 10{en && <><br />Si no pones ninguna, se usan las de español</>}</p>
          <input type="file" accept="image/*" multiple aria-label="Elegir fotos" disabled={shownPhotos.length >= 10} onChange={e => { void upload(e.target.files); e.target.value = ''; }} />
        </div>
        {(shownPhotos.length > 0 || uploading > 0) && <div className="photo-grid">
          {shownPhotos.map((u, i) => <div className="photo-thumb" key={u}><img src={u} alt="" />{i === 0 && <em>Portada</em>}
            <div className="photo-tools">{i > 0 && <button type="button" aria-label="Mover antes" onClick={() => move(i, i - 1)}>←</button>}{i < shownPhotos.length - 1 && <button type="button" aria-label="Mover después" onClick={() => move(i, i + 1)}>→</button>}</div>
            <button type="button" className="photo-x" aria-label="Quitar foto" onClick={() => setShownPhotos(shownPhotos.filter(x => x !== u))}><X size={14} /></button></div>)}
          {Array.from({ length: uploading }, (_, i) => <div className="photo-thumb loading" key={`l${i}`} />)}
        </div>}
      </div>

      <div className="field">{en ? 'Día y hora en inglés (solo si es diferente)' : kind === 'event' ? 'Día y hora' : 'Día y hora (opcional)'}
        <DateTimePicker key={lang} value={en ? startsAtEn : startsAt} onChange={en ? setStartsAtEn : setStartsAt} />
        {(en ? startsAtEn : kind === 'announcement' && startsAt) && <button type="button" className="text-button" onClick={() => (en ? setStartsAtEn : setStartsAt)('')}>Quitar fecha</button>}
        <small>{en ? 'Si no la pones, usa la misma de español.' : 'Cuando llegue esa hora deja de aparecer en la página.'}</small></div>
      <label className="field">{en ? 'Place (optional)' : 'Lugar (opcional)'}<input key={`l-${lang}`} maxLength={160} value={en ? locationEn : location} onChange={e => (en ? setLocationEn : setLocation)(e.target.value)} placeholder={en ? (location || 'Church, 141 Audubon Ave') : 'Iglesia, 141 Audubon Ave'} /></label>

      {kind === 'event' && <div className="option-card">
        <Switch checked={rsvp} onChange={setRsvp} label="Pedir que confirmen asistencia" hint="La gente se registra con su nombre y teléfono (RSVP)." />
        {rsvp && <>
          <label className="field">Cupo máximo del evento (opcional)<input type="number" min={1} max={5000} value={capacity} onChange={e => setCapacity(e.target.value)} placeholder="Sin límite" /><small>Cuando se llene, ya no aparece el botón de confirmar.</small></label>
          <label className="field">Máximo de personas por inscripción<select value={maxPer} onChange={e => setMaxPer(e.target.value)}>{Array.from({ length: 10 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n} {n === 1 ? 'persona' : 'personas'}</option>)}</select><small>Lo máximo que una sola persona puede anotar (ella y sus invitados).</small></label>
        </>}
      </div>}

      <div className="field">¿Quién puede verlo?
        <div className="vis-cards" role="radiogroup" aria-label="Quién puede verlo">
          {visibilityCards.map(({ v, icon: Icon, title: t, text }) => <button type="button" role="radio" aria-checked={visibility === v} key={v} className="vis-card" onClick={() => setVisibility(v)}>
            <Icon size={22} aria-hidden /><strong>{t}</strong><small>{text}</small></button>)}
        </div>
      </div>

      <div className="option-card"><Switch checked={published} onChange={setPublished} label="Publicado" hint="Apágalo para esconderlo sin borrarlo." /></div>
      {!post && published && visibility === 'public' && <div className="option-card"><Switch checked={notify} onChange={setNotify} label="Avisar con una notificación" hint="Les llega a quienes activaron las notificaciones en el sitio." /></div>}

      <div className="modal-actions sticky"><button type="button" className="button secondary" onClick={close}>Cancelar</button><button className="button primary" disabled={busy || uploading > 0}>{busy ? 'Guardando…' : uploading ? 'Subiendo fotos…' : 'Guardar'}</button></div>
    </form>
  </Modal>;
}

export function PostsAdmin({ canEdit }: { canEdit: boolean }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [rsvps, setRsvps] = useState<Rsvp[]>([]);
  const [editing, setEditing] = useState<Post | 'new' | null>(null);
  const [viewing, setViewing] = useState<Post | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    if (!supabase) return;
    const [p, r] = await Promise.all([
      supabase.from('eh_posts').select('*').eq('church_id', churchId).order('created_at', { ascending: false }),
      supabase.from('eh_rsvps').select('post_id,name,phone,guests,created_at').order('created_at', { ascending: false }),
    ]);
    if (p.error || r.error) { setError('No pudimos cargar las publicaciones.'); return; }
    setPosts(p.data as Post[]); setRsvps(r.data as Rsvp[]);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const count = (id: string) => rsvps.filter(r => r.post_id === id).reduce((n, r) => n + r.guests, 0);
  const finished = (p: Post) => isPast(p.starts_at) && isPast(p.starts_at_en || p.starts_at);
  const remove = async (post: Post) => {
    if (!supabase || !window.confirm(`¿Borrar "${post.title}"? No se puede deshacer.`)) return;
    setBusy(true); setError('');
    const { error: err } = await supabase.rpc('eh_delete_post', { p_id: post.id });
    setBusy(false);
    if (err) setError(err.message); else await load();
  };
  return <section className="admin-card"><h2>Eventos y anuncios</h2>
    <p>Lo que publiques aquí aparece en la página principal según quién quieras que lo vea. Lo que tiene fecha desaparece solo cuando llega su hora.</p>
    {canEdit && <button className="button primary" onClick={() => setEditing('new')}>Nueva publicación</button>}
    {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="notice" role="status">{message}</p>}
    <div className="people-list">{posts.map(p => <article className="person-row" key={p.id} style={finished(p) ? { opacity: .65 } : undefined}>
      <span className="post-thumb" aria-hidden="true">{p.photos[0] ? <img src={p.photos[0]} alt="" /> : p.kind === 'event' ? '📅' : '📢'}</span>
      <div className="person-info"><strong>{p.title}</strong><span>{p.kind === 'event' ? when(p.starts_at) : p.starts_at ? `Anuncio hasta ${when(p.starts_at)}` : 'Anuncio'} · {visibilityNames[p.visibility]}{p.title_en ? ' · ES + EN' : ''}</span>
        {p.rsvp_enabled && <span>{count(p.id)} personas confirmadas{p.capacity ? ` de ${p.capacity}` : ''}</span>}</div>
      <div className="person-tags"><span className={`tag ${finished(p) ? 'pending' : p.published ? 'approved' : 'suspended'}`}>{finished(p) ? 'Ya pasó' : p.published ? 'Publicado' : 'Oculto'}</span></div>
      <div className="person-actions">
        <button className="button secondary" onClick={() => void navigator.clipboard.writeText(postLink(p.slug)).then(() => setMessage('Enlace copiado.'))}>Copiar enlace</button>
        {p.rsvp_enabled && <button className="button secondary" onClick={() => setViewing(p)}>Ver confirmados</button>}
        {canEdit && <><button className="button secondary" onClick={() => setEditing(p)}>Editar</button><button className="button secondary" disabled={busy} onClick={() => void remove(p)}>Borrar</button></>}
      </div></article>)}
      {posts.length === 0 && <p>Todavía no hay publicaciones.</p>}</div>
    {editing && <PostForm post={editing === 'new' ? null : editing} close={() => setEditing(null)} saved={async () => { await load(); setMessage('Publicación guardada.'); }} />}
    {viewing && <Modal title={`Confirmados: ${viewing.title}`} close={() => setViewing(null)}>
      <p>{count(viewing.id)} personas{viewing.capacity ? ` de ${viewing.capacity} cupos` : ''}.</p>
      <div className="people-list">{rsvps.filter(r => r.post_id === viewing.id).map(r => <div className="person-row" key={r.phone}><div className="person-info"><strong>{r.name}</strong><span>{r.phone} · {r.guests} {r.guests === 1 ? 'persona' : 'personas'}</span></div></div>)}
        {count(viewing.id) === 0 && <p>Todavía nadie se ha registrado.</p>}</div>
      <div className="modal-actions"><button className="button secondary" onClick={() => setViewing(null)}>Cerrar</button></div></Modal>}
  </section>;
}

/** Todos los registros (RSVP) de todos los eventos, los más recientes primero. */
export function RegistrationsAdmin() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [rsvps, setRsvps] = useState<Rsvp[]>([]);
  const [range, setRange] = useState<Range>(defaultRange);
  const [eventId, setEventId] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!supabase) return;
    void Promise.all([
      supabase.from('eh_posts').select('id,title,kind,starts_at,rsvp_enabled').eq('church_id', churchId),
      supabase.from('eh_rsvps').select('post_id,name,phone,guests,created_at').order('created_at', { ascending: false }),
    ]).then(([p, r]) => { if (p.error || r.error) setError('No pudimos cargar los registros.'); else { setPosts(p.data as Post[]); setRsvps(r.data as Rsvp[]); } });
  }, []);
  const title = (id: string) => posts.find(p => p.id === id)?.title || 'Evento borrado';
  const shown = useMemo(() => rsvps.filter(r => inRange(r.created_at, range) && (!eventId || r.post_id === eventId) && (!query.trim() || `${r.name} ${r.phone}`.toLowerCase().includes(query.trim().toLowerCase()))), [rsvps, range, eventId, query]);
  const people = shown.reduce((n, r) => n + r.guests, 0);
  const download = () => {
    const rows = [['Fecha', 'Evento', 'Nombre', 'Teléfono', 'Personas'], ...shown.map(r => [new Date(r.created_at).toLocaleString('es'), title(r.post_id), r.name, r.phone, String(r.guests)])];
    const csv = '﻿' + rows.map(c => c.map(v => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'registros.csv'; a.click(); URL.revokeObjectURL(a.href);
  };
  return <section className="admin-card"><h2>Quién se registró</h2>
    <p>Las personas que confirmaron asistencia, de la más reciente a la más antigua.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <DateRangeFilter value={range} onChange={setRange} />
    <div className="filter-row">
      <label className="field">Evento<select value={eventId} onChange={e => setEventId(e.target.value)}><option value="">Todos los eventos</option>{posts.filter(p => p.rsvp_enabled).map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
      <label className="field">Buscar<input type="search" placeholder="Nombre o teléfono" value={query} onChange={e => setQuery(e.target.value)} /></label>
    </div>
    <p className="summary"><Users size={18} aria-hidden /> <strong>{shown.length}</strong> registros · <strong>{people}</strong> personas {shown.length > 0 && <button type="button" className="text-button" onClick={download}>Descargar Excel (CSV)</button>}</p>
    <div className="people-list">{shown.map(r => <article className="person-row" key={`${r.post_id}${r.phone}`}>
      <div className="person-info"><strong>{r.name}</strong><span>{r.phone} · {r.guests} {r.guests === 1 ? 'persona' : 'personas'}</span><span>{title(r.post_id)}</span></div>
      <span className="tag">{whenShort(r.created_at)}</span></article>)}
      {shown.length === 0 && <p>No hay registros en este período.</p>}</div>
  </section>;
}
