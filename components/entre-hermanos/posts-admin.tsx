'use client';
import { useLive } from '@/lib/use-live';
import { Fold } from '@/components/entre-hermanos/fold';

import { formatPhone } from '@/lib/entre-hermanos/directory';
import { useConfirm } from '@/components/entre-hermanos/confirm';
import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { siteContent } from '@/lib/site-content';
import { ShareButton } from '@/components/events/ShareButton';
import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Globe2, ImagePlus, Link2, Lock, Megaphone, X } from 'lucide-react';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { shrinkImage } from '@/lib/entre-hermanos/image';
import { formatWhen, isPast, isRepeating, repeatLabel, type Remind, type RepeatKind } from '@/lib/posts';
import { usePhotoCropper } from '@/components/entre-hermanos/photo-cropper';
import { Modal } from '@/components/entre-hermanos/modal';
import { DateTimePicker } from '@/components/entre-hermanos/date-picker';

export type Post = {
  id: string; kind: 'announcement' | 'event'; slug: string; title: string; description: string; photos: string[];
  starts_at: string | null; location: string | null; visibility: 'public' | 'members' | 'link';
  rsvp_enabled: boolean; capacity: number | null; max_per_person?: number; published: boolean; created_at: string;
  title_en?: string | null; description_en?: string | null; photos_en?: string[] | null; starts_at_en?: string | null; location_en?: string | null;
  repeat_kind?: RepeatKind; repeat_days?: number[]; repeat_time?: string | null; remind?: Remind;
};
type Rsvp = { post_id: string; name: string; phone: string; guests: number; created_at: string };

const visibilityNames = { public: 'Todos (página principal)', members: 'Solo miembros de Entre Hermanos', link: 'Solo con el enlace' } as const;
const visibilityCards = [
  { v: 'public', icon: Globe2, title: 'Todos', text: 'Sale en la página principal para cualquiera que entre.' },
  { v: 'members', icon: Lock, title: 'Solo miembros', text: 'Lo ve quien ya entró a Entre Hermanos con su código.' },
  { v: 'link', icon: Link2, title: 'Solo con el enlace', text: 'No sale en la página; lo ve quien reciba el enlace.' },
] as const;
const toLocalInput = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const churchAddress = siteContent.address.full;
const postLink = (slug: string) => `${window.location.origin}/eventos/${slug}`;
const when = (iso: string, locale: string) => formatWhen(iso, locale, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
const whenShort = (iso: string, locale: string) => new Date(iso).toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return <button type="button" role="switch" aria-checked={checked} className="switch-row" onClick={() => onChange(!checked)}>
    <span><strong>{label}</strong>{hint && <small>{hint}</small>}</span><span className="switch" aria-hidden><i /></span></button>;
}

function PostForm({ post, close, saved }: { post: Post | null; close: () => void; saved: () => Promise<void> }) {
  const { t, locale } = useLanguage();
  const [kind, setKind] = useState<Post['kind']>(post?.kind || 'event');
  const [title, setTitle] = useState(post?.title || '');
  const [description, setDescription] = useState(post?.description || '');
  const [photos, setPhotos] = useState<string[]>(post?.photos || []);
  const [startsAt, setStartsAt] = useState(toLocalInput(post?.starts_at || null));
  const [location, setLocation] = useState(post ? post.location || '' : churchAddress);
  const [otherPlace, setOtherPlace] = useState(!!post && post.location !== churchAddress);
  // Vacío en inglés = el mismo lugar que en español.
  const [otherPlaceEn, setOtherPlaceEn] = useState(!!post?.location_en && post.location_en !== churchAddress);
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
  // Fijo: se repite y nunca vence. Los días son 0 = domingo … 6 = sábado.
  const [repeatKind, setRepeatKind] = useState<RepeatKind>(post?.repeat_kind || 'none');
  const [repeatDays, setRepeatDays] = useState<number[]>(post?.repeat_days || []);
  const [repeatTime, setRepeatTime] = useState(post?.repeat_time || '');
  const [remind, setRemind] = useState<Remind>(post?.remind || 'both');
  const repeats = repeatKind !== 'none';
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
        if (up) throw new Error(t('No se pudo subir una foto.'));
        const url = supabase.storage.from('eh-events').getPublicUrl(path).data.publicUrl;
        setShownPhotos(p => [...p, url]);
      } catch (e) { setError(e instanceof Error ? e.message : t('No se pudo subir la foto.')); }
      finally { setUploading(n => n - 1); }
    }
  };
  const move = (i: number, to: number) => setShownPhotos(p => { const a = [...p]; const [x] = a.splice(i, 1); a.splice(to, 0, x); return a; });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    // La otra pestaña no está en pantalla, así que se valida aquí.
    if (title.trim().length < 3 || !description.trim()) { setLang('es'); setError(t('Escribe el título y la descripción en español.')); return; }
    if (titleEn.trim() && titleEn.trim().length < 3) { setLang('en'); setError(t('El título en inglés necesita al menos 3 letras.')); return; }
    if (!titleEn.trim() && (descriptionEn.trim() || photosEn.length)) { setLang('en'); setError(t('Escribe el título en inglés; sin él no aparece en teléfonos en inglés.')); return; }
    if (repeats && !repeatDays.length) { setError(t('Elige el día en que se repite.')); return; }
    setBusy(true); setError('');
    const { data: savedId, error: err } = await supabase.rpc('eh_save_post', { p_church: churchId, p_post: {
      id: post?.id || null, kind, title, description, photos, location, visibility, published,
      starts_at: !repeats && startsAt ? new Date(startsAt).toISOString() : null,
      repeat_kind: repeatKind, repeat_days: repeats ? repeatDays : [], repeat_time: repeats && repeatTime ? repeatTime : null, remind,
      title_en: titleEn, description_en: descriptionEn, photos_en: photosEn, location_en: locationEn,
      starts_at_en: startsAtEn ? new Date(startsAtEn).toISOString() : null,
      rsvp_enabled: kind === 'event' && !repeats && rsvp, capacity: kind === 'event' && rsvp && capacity ? Number(capacity) : null, max_per_person: Number(maxPer),
    } });
    setBusy(false);
    if (err) { setError(err.message || t('No se pudo guardar.')); return; }
    // Aviso por notificación solo al crear, si está publicado y es para todos.
    if (!post && notify && published && visibility === 'public' && savedId) {
      try { await supabase.functions.invoke('push-send', { body: { post_id: savedId } }); } catch { /* el aviso es opcional */ }
    }
    await saved(); close();
  };

  return <Modal title={post ? t('Editar publicación') : t('Nueva publicación')} close={close} wide>
    {cropper.node}
    <form onSubmit={save} className="post-form">
      {error && <p className="form-error" role="alert">{t(error)}</p>}

      <div className="seg big" role="group" aria-label={t('Tipo de publicación')}>
        <button type="button" aria-pressed={kind === 'event'} onClick={() => setKind('event')}><CalendarDays size={18} />{t('Evento')}</button>
        <button type="button" aria-pressed={kind === 'announcement'} onClick={() => setKind('announcement')}><Megaphone size={18} />{t('Anuncio')}</button>
      </div>

      <div className="seg big" role="group" aria-label={t('Idioma de la publicación')}>
        <button type="button" aria-pressed={!en} disabled={uploading > 0} onClick={() => setLang('es')}>Español</button>
        <button type="button" aria-pressed={en} disabled={uploading > 0} onClick={() => setLang('en')}>{t('English (opcional)')}{titleEn || photosEn.length ? ' ✓' : ''}</button>
      </div>
      {en && <p className="notice">{t('En inglés solo se muestra lo que escribas aquí. Sin título en inglés, no aparece en teléfonos en inglés.')}</p>}

      <label className="field">{en ? 'Title' : t('Título')}<input key={`t-${lang}`} maxLength={120} value={en ? titleEn : title} onChange={e => (en ? setTitleEn : setTitle)(e.target.value)} placeholder={en ? 'E.g. Family dinner' : kind === 'event' ? t('Ej. Cena de hermanos') : t('Ej. Nueva clase de inglés')} /></label>
      <label className="field">{en ? 'Description' : t('Descripción')}<textarea key={`d-${lang}`} rows={4} maxLength={2000} value={en ? descriptionEn : description} onChange={e => (en ? setDescriptionEn : setDescription)(e.target.value)} /></label>

      <div className="field">{en ? t('Fotos en inglés') : t('Fotos')}
        <div className={`dropzone${dragging ? ' over' : ''}`}
          onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); void upload(e.dataTransfer.files); }}>
          <ImagePlus size={30} aria-hidden />
          <p><strong>{t('Arrastra tus fotos aquí')}</strong><br />{t('o toca para elegirlas · hasta 10')}{en && <><br />{t('Si no pones ninguna, en inglés sale sin fotos')}</>}</p>
          <input type="file" accept="image/*" multiple aria-label={t('Elegir fotos')} disabled={shownPhotos.length >= 10} onChange={e => { void upload(e.target.files); e.target.value = ''; }} />
        </div>
        {(shownPhotos.length > 0 || uploading > 0) && <div className="photo-grid">
          {shownPhotos.map((u, i) => <div className="photo-thumb" key={u}><img src={u} alt="" />{i === 0 && <em>{t('Portada')}</em>}
            <div className="photo-tools">{i > 0 && <button type="button" aria-label={t('Mover antes')} onClick={() => move(i, i - 1)}>←</button>}{i < shownPhotos.length - 1 && <button type="button" aria-label={t('Mover después')} onClick={() => move(i, i + 1)}>→</button>}</div>
            <button type="button" className="photo-x" aria-label={t('Quitar foto')} onClick={() => setShownPhotos(shownPhotos.filter(x => x !== u))}><X size={14} /></button></div>)}
          {Array.from({ length: uploading }, (_, i) => <div className="photo-thumb loading" key={`l${i}`} />)}
        </div>}
      </div>

      {!en && <div className="option-card">
        <Switch checked={repeats} onChange={on => { setRepeatKind(on ? 'weekly' : 'none'); if (on && !repeatDays.length) setRepeatDays([5]); }} label={t('Se repite (anuncio fijo)')} hint={t('Se queda siempre en la página hasta que lo apagues o lo borres. Sirve para cultos y reuniones semanales.')} />
        {repeats && <>
          <div className="seg" role="group" aria-label={t('Cómo se repite')}>
            <button type="button" aria-pressed={repeatKind === 'weekly'} onClick={() => setRepeatKind('weekly')}>{t('Cada semana')}</button>
            <button type="button" aria-pressed={repeatKind === 'last_of_month'} onClick={() => { setRepeatKind('last_of_month'); setRepeatDays(d => d.slice(0, 1)); }}>{t('Último del mes')}</button>
          </div>
          <div className="field">{repeatKind === 'weekly' ? t('Días') : t('Día (el último de cada mes)')}
            <div className="chips" role="group" aria-label={t('Días')}>{[1, 2, 3, 4, 5, 6, 0].map(d => {
              const on = repeatDays.includes(d);
              return <button type="button" className="chip" key={d} aria-pressed={on} onClick={() => setRepeatDays(repeatKind === 'weekly' ? (on ? repeatDays.filter(x => x !== d) : [...repeatDays, d]) : [d])}>{new Date(Date.UTC(2023, 0, 1 + d)).toLocaleDateString(locale, { weekday: 'long', timeZone: 'UTC' })}</button>;
            })}</div></div>
          <label className="field">{t('Hora')}<input type="time" value={repeatTime} onChange={e => setRepeatTime(e.target.value)} /></label>
          <label className="field">{t('Resaltarlo en la página')}<select value={remind} onChange={e => setRemind(e.target.value as Remind)}>
            <option value="both">{t('El día y un día antes ("Hoy" / "Mañana")')}</option>
            <option value="day">{t('Solo el mismo día ("Hoy")')}</option>
            <option value="before">{t('Solo un día antes ("Mañana")')}</option>
            <option value="none">{t('No resaltarlo')}</option></select>
            <small>{t('Siempre se ve en la página; esto solo le pone la etiqueta roja.')}</small></label>
        </>}
      </div>}

      {!repeats && <div className="field">{en ? t('Día y hora en inglés (solo si es diferente)') : t('Día y hora (opcional)')}
        <DateTimePicker key={lang} value={en ? startsAtEn : startsAt} onChange={en ? setStartsAtEn : setStartsAt} />
        {(en ? startsAtEn : startsAt) && <button type="button" className="text-button" onClick={() => (en ? setStartsAtEn : setStartsAt)('')}>{t('Quitar fecha')}</button>}
        <small>{en ? t('Si no la pones, usa la misma de español.') : t('Cuando llegue esa hora deja de aparecer en la página.')}</small></div>}
      {(() => {
        const label = en ? 'Place (optional)' : t('Lugar (opcional)');
        const value = en ? locationEn : location;
        const setValue = en ? setLocationEn : setLocation;
        const shownValue = en ? locationEn || location : location;
        const other = en ? otherPlaceEn || (!!shownValue && shownValue !== churchAddress) : otherPlace;
        const setOther = en ? setOtherPlaceEn : setOtherPlace;
        const otherLabel = en ? 'Other address' : t('Otra dirección');
        return <div className="field">{label}
          <div className="chips" role="group" aria-label={label}>
            <button type="button" className="chip" aria-pressed={!other && shownValue === churchAddress} onClick={() => { setOther(false); setValue(churchAddress); }}>{churchAddress}</button>
            <button type="button" className="chip" aria-pressed={other} onClick={() => { if (!other) setValue(''); setOther(true); }}>{otherLabel}</button>
          </div>
          {other && <input key={`l-${lang}`} maxLength={160} aria-label={otherLabel} placeholder={en ? location || 'Type the address' : t('Escribe la dirección')} value={value} onChange={e => setValue(e.target.value)} />}
        </div>;
      })()}

      {kind === 'event' && !repeats && <div className="option-card">
        <Switch checked={rsvp} onChange={setRsvp} label={t('Pedir que confirmen asistencia')} hint={t('La gente se registra con su nombre y teléfono (RSVP).')} />
        {rsvp && <>
          <label className="field">{t('Cupo máximo del evento (opcional)')}<input type="number" min={1} max={5000} value={capacity} onChange={e => setCapacity(e.target.value)} placeholder={t('Sin límite')} /><small>{t('Cuando se llene, ya no aparece el botón de confirmar.')}</small></label>
          <label className="field">{t('Máximo de personas por inscripción')}<select value={maxPer} onChange={e => setMaxPer(e.target.value)}>{Array.from({ length: 10 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n} {n === 1 ? t('persona') : t('personas')}</option>)}</select><small>{t('Lo máximo que una sola persona puede anotar (ella y sus invitados).')}</small></label>
        </>}
      </div>}

      <div className="field">{t('¿Quién puede verlo?')}
        <div className="vis-cards" role="radiogroup" aria-label={t('Quién puede verlo')}>
          {visibilityCards.map(({ v, icon: Icon, title: name, text }) => <button type="button" role="radio" aria-checked={visibility === v} key={v} className="vis-card" onClick={() => setVisibility(v)}>
            <Icon size={22} aria-hidden /><strong>{t(name)}</strong><small>{t(text)}</small></button>)}
        </div>
      </div>

      <div className="option-card"><Switch checked={published} onChange={setPublished} label={t('Publicado')} hint={t('Apágalo para esconderlo sin borrarlo.')} /></div>
      {!post && published && visibility === 'public' && <div className="option-card"><Switch checked={notify} onChange={setNotify} label={t('Avisar con una notificación')} hint={t('Les llega a quienes activaron las notificaciones en el sitio.')} /></div>}

      <div className="modal-actions sticky"><button type="button" className="button secondary" onClick={close}>{t('Cancelar')}</button><button className="button primary" disabled={busy || uploading > 0}>{busy ? t('Guardando…') : uploading ? t('Subiendo fotos…') : t('Guardar')}</button></div>
    </form>
  </Modal>;
}

export function PostsAdmin({ canEdit }: { canEdit: boolean }) {
  const { t, locale } = useLanguage();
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
    if (p.error || r.error) { setError(t('No pudimos cargar las publicaciones.')); return; }
    setPosts(p.data as Post[]); setRsvps(r.data as Rsvp[]);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useLive(load, ['eh_posts', 'eh_rsvps']);
  const count = (id: string) => rsvps.filter(r => r.post_id === id).reduce((n, r) => n + r.guests, 0);
  const download = (post: Post) => {
    const rows = [[t('Fecha'), t('Nombre'), t('Teléfono'), t('Personas')], ...rsvps.filter(r => r.post_id === post.id).map(r => [new Date(r.created_at).toLocaleString(locale), r.name, formatPhone(r.phone), String(r.guests)])];
    // Un texto que empieza con = + - @ se abriría en Excel como fórmula.
    const cell = (v: string) => `"${(/^[=@\t\r]|^[+-](?![0-9]+$)/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + rows.map(c => c.map(cell).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `${post.slug}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const finished = (p: Post) => isPast(p.starts_at) && isPast(p.starts_at_en || p.starts_at);
  const confirm = useConfirm();
  const remove = async (post: Post) => {
    if (!supabase || !await confirm.ask({ title: t('Borrar publicación'), message: t('¿Borrar "{title}"? No se puede deshacer.', { title: post.title }), confirm: t('Borrar'), danger: true })) return;
    setBusy(true); setError('');
    const { error: err } = await supabase.rpc('eh_delete_post', { p_id: post.id });
    setBusy(false);
    if (err) setError(err.message); else await load();
  };
  return <>{confirm.node}<Fold title={t('Eventos y anuncios')}>
    <p>{t('Lo que publiques aquí aparece en la página principal según quién quieras que lo vea. Lo que tiene fecha desaparece solo cuando llega su hora.')}</p>
    {canEdit && <button className="button primary" onClick={() => setEditing('new')}>{t('Nueva publicación')}</button>}
    {error && <p className="form-error" role="alert">{t(error)}</p>}{message && <p className="notice" role="status">{t(message)}</p>}
    <div className="people-list">{posts.map(p => <article className="person-row" key={p.id} style={finished(p) ? { opacity: .65 } : undefined}>
      <span className="post-thumb" aria-hidden="true">{p.photos[0] ? <img src={p.photos[0]} alt="" /> : p.kind === 'event' ? '📅' : '📢'}</span>
      <div className={p.kind === 'event' ? 'person-info opens' : 'person-info'} onClick={p.kind === 'event' ? () => setViewing(p) : undefined}><strong>{p.title}</strong><span>{isRepeating(p) ? `${t('Fijo')}: ${repeatLabel(p, locale)}` : !p.starts_at ? t(p.kind === 'event' ? 'Sin fecha' : 'Anuncio') : p.kind === 'event' ? when(p.starts_at, locale) : t('Anuncio hasta {when}', { when: when(p.starts_at, locale) })} · {t(visibilityNames[p.visibility])}{p.title_en ? ' · ES + EN' : ''}</span>
        {(p.rsvp_enabled || count(p.id) > 0) && <span>{t(p.capacity ? '{n} personas confirmadas de {max}' : '{n} personas confirmadas', { n: count(p.id), max: p.capacity || 0 })}</span>}</div>
      <div className="person-tags"><span className={`tag ${finished(p) ? 'pending' : p.published ? 'approved' : 'suspended'}`}>{finished(p) ? t('Ya pasó') : p.published ? t('Publicado') : t('Oculto')}</span></div>
      <div className="person-actions">
        <ShareButton className="button secondary" url={() => postLink(p.slug)} title={p.title} label={t('Compartir')} copied={t('Enlace copiado.')} />
        <button className="button secondary" onClick={() => void navigator.clipboard.writeText(postLink(p.slug)).then(() => setMessage(t('Enlace copiado.')))}>{t('Copiar enlace')}</button>
        {p.kind === 'event' && <button className="button secondary" onClick={() => setViewing(p)}>{t('Ver confirmados')} ({count(p.id)})</button>}
        {canEdit && <><button className="button secondary" onClick={() => setEditing(p)}>{t('Editar')}</button><button className="button secondary" disabled={busy} onClick={() => void remove(p)}>{t('Borrar')}</button></>}
      </div></article>)}
      {posts.length === 0 && <p>{t('Todavía no hay publicaciones.')}</p>}</div>
    {editing && <PostForm post={editing === 'new' ? null : editing} close={() => setEditing(null)} saved={async () => { await load(); setMessage(t('Publicación guardada.')); }} />}
    {viewing && <Modal title={t('Confirmados: {title}', { title: viewing.title })} close={() => setViewing(null)}>
      <p>{t(viewing.capacity ? '{n} personas de {max} cupos.' : '{n} personas.', { n: count(viewing.id), max: viewing.capacity || 0 })}</p>
      {!viewing.rsvp_enabled && <p className="notice">{t('Este evento no está pidiendo confirmación. Para activarla toca Editar y enciende "Pedir que confirmen asistencia".')}</p>}
      <div className="people-list">{rsvps.filter(r => r.post_id === viewing.id).map(r => <div className="person-row" key={r.phone}><div className="person-info"><strong>{r.name}</strong><span>{formatPhone(r.phone)} · {r.guests} {r.guests === 1 ? t('persona') : t('personas')}</span></div><span className="tag">{whenShort(r.created_at, locale)}</span></div>)}
        {count(viewing.id) === 0 && <p>{t('Todavía nadie se ha registrado.')}</p>}</div>
      <div className="modal-actions">{count(viewing.id) > 0 && <button type="button" className="button primary" onClick={() => download(viewing)}>{t('Descargar Excel (CSV)')}</button>}<button className="button secondary" onClick={() => setViewing(null)}>{t('Cerrar')}</button></div></Modal>}
  </Fold></>;
}
