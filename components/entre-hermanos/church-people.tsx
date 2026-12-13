'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Download, FileSpreadsheet, MessageCircle, Phone, Plus } from 'lucide-react';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { shrinkImage } from '@/lib/entre-hermanos/image';
import { usePhotoCropper } from '@/components/entre-hermanos/photo-cropper';
import { Modal } from '@/components/entre-hermanos/modal';
import { initials, normalize, normalizePhone, phoneDigits } from '@/lib/entre-hermanos/directory';
import { parseCsv, templateCsv, toPeople, type ImportResult } from '@/lib/entre-hermanos/import-people';

type ChurchPerson = {
  id: string; name: string; photo_path: string | null; phone: string | null; email: string | null; address: string | null;
  birthday: string | null; profession: string | null; ministries: string[]; notes: string | null;
  user_id: string | null; status: Status; family: string | null;
};
type Status = 'member' | 'visitor' | 'inactive';
export type Account = { user_id: string; name: string; phone: string | null; photo_url: string | null; email: string | null; status: string };

const statusLabels: Record<Status, string> = { member: 'Miembro', visitor: 'Visitante', inactive: 'Inactivo' };

// Fotos privadas: se piden enlaces temporales (1 hora) en cada carga.
const BUCKET = 'eh-people';
const suggested = ['Pastor', 'Anciano', 'Diácono', 'Alabanza', 'Ujier', 'Escuela dominical', 'Jóvenes', 'Danza', 'Multimedia', 'Líder de grupo', 'Limpieza', 'Cocina'];

function PersonForm({ person, photoUrl, known, families, relatives, isAdmin, close, saved }: { person: ChurchPerson | null; photoUrl?: string; known: string[]; families: string[]; relatives: string[]; isAdmin: boolean; close: () => void; saved: (message: string) => Promise<void> }) {
  const [form, setForm] = useState({ name: person?.name || '', phone: person?.phone || '', email: person?.email || '', address: person?.address || '', birthday: person?.birthday || '', profession: person?.profession || '', notes: person?.notes || '', family: person?.family || '', status: person?.status || 'member' });
  const [ministries, setMinistries] = useState<string[]>(person?.ministries || []);
  const [custom, setCustom] = useState('');
  const [photoPath, setPhotoPath] = useState(person?.photo_path || '');
  const [preview, setPreview] = useState(photoUrl || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cropper = usePhotoCropper();
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value }) });
  const toggle = (m: string) => setMinistries(list => list.includes(m) ? list.filter(x => x !== m) : [...list, m].slice(0, 12));
  const addCustom = () => { const m = custom.trim(); if (m && !ministries.includes(m)) toggle(m); setCustom(''); };

  const upload = async (original?: File) => {
    if (!original || !supabase) return;
    const file = await cropper.ask(original, true);
    if (!file) return;
    setBusy(true); setError('');
    try {
      const path = `${churchId}/${crypto.randomUUID()}.jpg`;
      const blob = await shrinkImage(file, 600);
      const { error: up } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
      if (up) throw new Error('No se pudo subir la foto.');
      setPhotoPath(path); setPreview(URL.createObjectURL(blob));
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo subir la foto.'); }
    finally { setBusy(false); }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const phone = form.phone.trim() ? normalizePhone(form.phone) : '';
    if (form.phone.trim() && !/^\+[1-9]\d{7,14}$/.test(phone)) { setError('Revisa el teléfono. Para EE. UU. escribe los 10 dígitos.'); return; }
    setBusy(true); setError('');
    const { error: err } = await supabase.rpc('eh_save_person', { p_church: churchId, p_person: { ...form, id: person?.id || null, phone, ministries, photo_path: photoPath } });
    setBusy(false);
    if (err) { setError(err.message || 'No se pudo guardar.'); return; }
    if (person?.photo_path && person.photo_path !== photoPath) await supabase.storage.from(BUCKET).remove([person.photo_path]);
    await saved('Información guardada.'); close();
  };

  const remove = async () => {
    if (!supabase || !person || !window.confirm(`¿Eliminar la información de ${person.name}? No se puede deshacer.`)) return;
    setBusy(true); setError('');
    const { error: err } = await supabase.rpc('eh_delete_person', { p_id: person.id });
    setBusy(false);
    if (err) { setError(err.message || 'No se pudo eliminar.'); return; }
    if (person.photo_path) await supabase.storage.from(BUCKET).remove([person.photo_path]);
    await saved('Persona eliminada.'); close();
  };

  return <Modal title={person ? person.name : 'Nuevo hermano'} close={close} wide>
    {cropper.node}
    <form onSubmit={save} className="post-form">
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="photo-row">
        <span className="avatar" style={{ width: 96, height: 96 }} aria-hidden="true">{preview ? <img src={preview} alt="" /> : initials(form.name)}</span>
        <div><label className="button secondary">{preview ? 'Cambiar foto' : 'Poner foto'}<input type="file" accept="image/*" hidden onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
          {preview && <button type="button" className="text-button" onClick={() => { setPhotoPath(''); setPreview(''); }}>Quitar foto</button>}</div>
      </div>
      {person?.user_id && <p className="notice">Tiene cuenta en Entre Hermanos: el nombre y el teléfono se mantienen iguales en los dos lados.</p>}
      <label className="field">Nombre completo<input required minLength={2} maxLength={80} autoComplete="off" {...field('name')} /></label>
      <div className="filter-row">
        <label className="field">Estado<select {...field('status')}>{Object.entries(statusLabels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="field">Familia<input maxLength={60} list="eh-families" autoComplete="off" placeholder="Familia Pérez" {...field('family')} /><datalist id="eh-families">{families.map(f => <option key={f} value={f} />)}</datalist></label>
      </div>
      {relatives.length > 0 && <p className="notice">En la misma familia: {relatives.join(', ')}.</p>}
      <div className="filter-row">
        <label className="field">Teléfono<input type="tel" inputMode="tel" maxLength={30} autoComplete="off" placeholder="914 555 0123" {...field('phone')} /></label>
        <label className="field">Cumpleaños<input type="date" {...field('birthday')} /></label>
      </div>
      <label className="field">Dirección<input maxLength={200} autoComplete="off" {...field('address')} /></label>
      <div className="filter-row">
        <label className="field">Profesión u oficio<input maxLength={80} {...field('profession')} /></label>
        <label className="field">Correo<input type="email" maxLength={254} autoComplete="off" {...field('email')} /></label>
      </div>
      <fieldset className="field lang-field"><legend>Qué hace en la iglesia</legend>
        <div className="chips">{[...new Set([...suggested, ...known, ...ministries])].map(m => <button type="button" key={m} className="chip" aria-pressed={ministries.includes(m)} onClick={() => toggle(m)}>{m}</button>)}</div>
        <div className="chip-add"><input maxLength={40} placeholder="Otro ministerio" aria-label="Otro ministerio" value={custom} onChange={e => setCustom(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} />
          <button type="button" className="button secondary" onClick={addCustom}>Agregar</button></div>
      </fieldset>
      <label className="field">Notas (opcional)<textarea rows={3} maxLength={1000} {...field('notes')} /></label>
      {person && isAdmin && <div className="danger-zone"><button type="button" className="button danger" disabled={busy} onClick={() => void remove()}>Eliminar</button></div>}
      <div className="modal-actions sticky"><button type="button" className="button secondary" onClick={close}>Cancelar</button><button className="button primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button></div>
    </form>
  </Modal>;
}

function ImportPeople({ close, done }: { close: () => void; done: (message: string) => Promise<void> }) {
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const read = async (file?: File) => {
    if (!file) return;
    setError(''); setResult(null);
    if (file.size > 2 * 1024 * 1024) { setError('El archivo pesa más de 2 MB.'); return; }
    setBusy(true);
    try {
      let table: unknown[][];
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import('read-excel-file/browser');
        table = await readSheet(file);
      } else if (/\.csv$/i.test(file.name)) {
        const bytes = await file.arrayBuffer();
        let text: string;
        // Excel a veces guarda el CSV sin UTF-8 y se perderían los acentos.
        try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder('windows-1252').decode(bytes); }
        table = parseCsv(text);
      } else throw new Error();
      setResult(toPeople(table));
    } catch { setError('No pude leer el archivo. Guárdalo como Excel (.xlsx) o CSV.'); }
    finally { setBusy(false); }
  };

  const send = async () => {
    if (!supabase || !result?.rows.length) return;
    setBusy(true); setError('');
    const { data, error: err } = await supabase.rpc('eh_import_people', { p_church: churchId, p_rows: result.rows });
    setBusy(false);
    if (err) { setError(err.message || 'No se pudo importar.'); return; }
    const r = data as { added: number; updated: number; skipped: number };
    await done(`Importación lista: ${r.added} nuevos, ${r.updated} completados, ${r.skipped} sin cambios.`); close();
  };

  const template = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([templateCsv()], { type: 'text/csv;charset=utf-8' })); a.download = 'plantilla-hermanos.csv'; a.click(); URL.revokeObjectURL(a.href); };

  return <Modal title="Importar desde Excel" close={close} wide>
    <ol className="import-steps">
      <li>Descarga la plantilla y llénala en Excel, o usa tu propio archivo con una columna <strong>Nombre</strong>.</li>
      <li>Las fechas van como mes/día/año. Los ministerios se separan con punto y coma.</li>
      <li>No duplica ni borra: a quien ya existe solo le llena lo que le faltaba.</li>
    </ol>
    <button type="button" className="button secondary" onClick={template}><Download size={18} aria-hidden />Descargar plantilla</button>
    <label className="field">Tu archivo (.xlsx o .csv)<input type="file" accept=".xlsx,.csv" onChange={e => { void read(e.target.files?.[0]); e.target.value = ''; }} /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    {result && <>
      <p className="notice" role="status"><strong>{result.rows.length}</strong> personas listas para importar.</p>
      {result.rows.length > 0 && <div className="import-preview"><table><thead><tr><th>Nombre</th><th>Teléfono</th><th>Familia</th><th>Ministerios</th></tr></thead>
        <tbody>{result.rows.slice(0, 5).map((r, i) => <tr key={i}><td>{r.name}</td><td>{r.phone}</td><td>{r.family}</td><td>{r.ministries.join(', ')}</td></tr>)}</tbody></table></div>}
      {result.problems.length > 0 && <ul className="import-problems">{result.problems.slice(0, 8).map(p => <li key={p}>{p}</li>)}{result.problems.length > 8 && <li>…y {result.problems.length - 8} más.</li>}</ul>}
    </>}
    <div className="modal-actions"><button type="button" className="button secondary" onClick={close}>Cancelar</button>
      <button type="button" className="button primary" disabled={busy || !result?.rows.length} onClick={() => void send()}>{busy ? 'Un momento…' : `Importar ${result?.rows.length || ''}`}</button></div>
  </Modal>;
}

/** Aviso de cuentas de Entre Hermanos que todavía no tienen ficha. No se muestra si no falta nadie. */
export function MissingAccounts({ missing, done }: { missing: Account[]; done: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!missing.length) return null;
  const add = async () => {
    if (!supabase) return;
    setBusy(true); setError('');
    const { error: err } = await supabase.rpc('eh_sync_accounts', { p_church: churchId, p_users: missing.map(a => a.user_id) });
    if (err) setError(err.message || 'No se pudo sincronizar.'); else await done();
    setBusy(false);
  };
  return <div className="sync-alert" role="alert">
    <AlertTriangle size={24} aria-hidden />
    <div><strong>{missing.length === 1 ? '1 persona tiene cuenta y no está en Hermanos' : `${missing.length} personas tienen cuenta y no están en Hermanos`}</strong>
      <span>{missing.map(a => a.name).join(', ')}</span>{error && <span className="field-error">{error}</span>}</div>
    <button type="button" className="button primary" disabled={busy} onClick={() => void add()}>{busy ? 'Agregando…' : missing.length === 1 ? 'Agregar' : 'Agregar todos'}</button>
  </div>;
}

/** Directorio interno de la iglesia. El servidor solo lo entrega al administrador y a editores. */
export function ChurchPeople({ isAdmin, accounts, changed }: { isAdmin: boolean; accounts: Account[]; changed: () => Promise<void> }) {
  const [people, setPeople] = useState<ChurchPerson[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<ChurchPerson | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [query, setQuery] = useState('');
  const [ministry, setMinistry] = useState('');
  const [view, setView] = useState<'all' | Status | 'birthday'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase.from('eh_people').select('id,user_id,name,photo_path,phone,email,address,birthday,profession,ministries,notes,status,family').eq('church_id', churchId).order('name').limit(2000);
    setLoading(false);
    if (err) { setError('No pudimos cargar la lista de hermanos.'); return; }
    const rows = (data || []) as ChurchPerson[];
    setPeople(rows); setError('');
    const paths = rows.map(p => p.photo_path).filter((p): p is string => !!p);
    if (!paths.length) return;
    const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
    setPhotos(Object.fromEntries((signed || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl])));
  }, []);
  // Se vuelve a cargar cuando cambian las cuentas (por ejemplo, al sincronizar).
  useEffect(() => { void load(); }, [load, accounts]);
  const saved = async (m: string) => { await load(); await changed(); setMessage(m); };

  const month = new Date().getMonth() + 1;
  const views: [typeof view, string, (p: ChurchPerson) => boolean][] = [
    ['all', 'Todos', () => true],
    ['member', 'Miembros', p => p.status === 'member'],
    ['visitor', 'Visitantes', p => p.status === 'visitor'],
    ['inactive', 'Inactivos', p => p.status === 'inactive'],
    ['birthday', 'Cumplen este mes', p => !!p.birthday && Number(p.birthday.slice(5, 7)) === month],
  ];
  const known = [...new Set(people.flatMap(p => p.ministries))].sort((a, b) => a.localeCompare(b, 'es'));
  const families = [...new Set(people.map(p => p.family).filter((f): f is string => !!f))].sort((a, b) => a.localeCompare(b, 'es'));
  const account = (id: string | null) => id ? accounts.find(a => a.user_id === id) : undefined;
  const photoOf = (p: ChurchPerson) => (p.photo_path && photos[p.photo_path]) || account(p.user_id)?.photo_url || undefined;
  const q = normalize(query);
  const match = views.find(v => v[0] === view)![2];
  const shown = people.filter(p => match(p) && (!ministry || p.ministries.includes(ministry)) && (!q || normalize(`${p.name} ${p.phone || ''} ${p.profession || ''} ${p.address || ''} ${p.family || ''} ${p.ministries.join(' ')}`).includes(q)));
  // Las cuentas sin ficha también se ven en la lista, marcadas.
  const pending = view === 'all' && !ministry && !loading && !error ? accounts.filter(a => a.status === 'approved' && !people.some(p => p.user_id === a.user_id) && (!q || normalize(`${a.name} ${a.phone || ''}`).includes(q))) : [];
  const birthdayText = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('es', { day: 'numeric', month: 'long' });
  const current = editing && editing !== 'new' ? editing : null;

  return <section className="admin-card">
    <div className="card-head"><div><h2>Hermanos ({people.length})</h2><p>Información privada de la iglesia. Solo la ven el administrador y los editores.</p></div>
      <div className="admin-actions"><button className="button secondary" onClick={() => setImporting(true)}><FileSpreadsheet size={20} aria-hidden />Importar Excel</button>
        <button className="button primary" onClick={() => setEditing('new')}><Plus size={20} aria-hidden />Agregar</button></div></div>
    {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="notice" role="status">{message}</p>}
    <div className="chips" role="group" aria-label="Ver">{views.map(([id, label, test]) => <button type="button" key={id} className="chip" aria-pressed={view === id} onClick={() => setView(id)}>{label} · {people.filter(test).length}</button>)}</div>
    <div className="filter-row">
      <label className="field">Buscar<input type="search" placeholder="Nombre, teléfono, familia o profesión" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <label className="field">Ministerio<select value={ministry} onChange={e => setMinistry(e.target.value)}><option value="">Todos</option>{known.map(m => <option key={m}>{m}</option>)}</select></label>
    </div>
    <ul className="roster">{shown.map(p => <li key={p.id}>
      <button type="button" className="roster-main" onClick={() => setEditing(p)}>
        <span className="avatar" style={{ width: 48, height: 48 }} aria-hidden="true">{photoOf(p) ? <img src={photoOf(p)} alt="" /> : initials(p.name)}</span>
        <span className="roster-name"><strong>{p.name}</strong><small>{[p.family, p.profession, view === 'birthday' && p.birthday ? birthdayText(p.birthday) : p.phone].filter(Boolean).join(' · ') || 'Sin datos'}</small></span>
        <span className="roster-tags">{p.status !== 'member' && <em className="tag pending">{statusLabels[p.status]}</em>}{p.ministries.slice(0, 3).map(m => <em className="tag" key={m}>{m}</em>)}{p.user_id && <em className="tag account">Con cuenta</em>}</span>
      </button>
      {p.phone && <span className="roster-actions">
        <a href={`tel:${p.phone}`} aria-label={`Llamar a ${p.name}`}><Phone size={18} aria-hidden /></a>
        <a href={`https://wa.me/${phoneDigits(p.phone)}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp a ${p.name}`}><MessageCircle size={18} aria-hidden /></a>
      </span>}
    </li>)}
    {pending.map(a => <li key={a.user_id} className="pending-row"><span className="roster-main">
      <span className="avatar" style={{ width: 48, height: 48 }} aria-hidden="true">{a.photo_url ? <img src={a.photo_url} alt="" /> : initials(a.name)}</span>
      <span className="roster-name"><strong>{a.name}</strong><small>{a.phone || a.email || 'Sin teléfono'}</small></span>
      <span className="roster-tags"><em className="tag pending">Con cuenta, sin ficha</em></span></span></li>)}</ul>
    {!loading && !error && shown.length + pending.length === 0 && <p>{people.length ? 'No hay personas con esa búsqueda.' : 'Todavía no hay nadie. Toca "Agregar" o importa tu Excel.'}</p>}
    {importing && <ImportPeople close={() => setImporting(false)} done={saved} />}
    {editing && <PersonForm person={current} photoUrl={current ? photoOf(current) : undefined} known={known} families={families}
      relatives={current?.family ? people.filter(p => p.id !== current.id && p.family === current.family).map(p => p.name) : []} isAdmin={isAdmin} close={() => setEditing(null)} saved={saved} />}
  </section>;
}
