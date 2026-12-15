'use client';

import { useLive } from '@/lib/use-live';
import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Download, FileSpreadsheet, MessageCircle, Pencil, Phone, Plus } from 'lucide-react';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { shrinkImage } from '@/lib/entre-hermanos/image';
import { usePhotoCropper } from '@/components/entre-hermanos/photo-cropper';
import { Modal } from '@/components/entre-hermanos/modal';
import { useConfirm } from '@/components/entre-hermanos/confirm';
import { AvatarButton } from '@/components/entre-hermanos/avatar-button';
import { VisitorParking } from '@/components/entre-hermanos/visitor-parking';
import { normalize, normalizePhone, phoneDigits, formatPhone } from '@/lib/entre-hermanos/directory';
import { parseCsv, templateCsv, toPeople, type ImportResult } from '@/lib/entre-hermanos/import-people';

export type ChurchPerson = {
  id: string; name: string; photo_path: string | null; phone: string | null; email: string | null; address: string | null;
  birthday: string | null; profession: string | null; ministries: string[]; notes: string | null;
  user_id: string | null; status: Status; family: string | null; languages: string[];
  parking_spot: string | null; car_type: string | null; car_make: string | null; car_model: string | null; car_plate: string | null;
};
export const carTypes = ['Carro', 'SUV', 'Van', 'Camioneta', 'Moto', 'Otro'];
type Status = 'member' | 'visitor' | 'inactive';
const placeholderName = (n: string) => ['sin nombre', 'miembro'].includes(n.trim().toLowerCase());
export type Account = { user_id: string; name: string; phone: string | null; photo_url: string | null; email: string | null; status: string };

const statusLabels: Record<Status, string> = { member: 'Activo', visitor: 'Visitante', inactive: 'Inactivo' };

// Fotos privadas: se piden enlaces temporales (1 hora) en cada carga.
const BUCKET = 'eh-people';
const spoken = ['Español', 'Inglés'];
const suggested = ['Visitante', 'Anciano', 'Diácono', 'Alabanza', 'Ujier', 'Escuela dominical', 'Jóvenes', 'Danza', 'Multimedia', 'Líder de grupo', 'Limpieza', 'Cocina'];

function PersonForm({ person, account, startAs = 'member', photoUrl, known, families, relatives, isAdmin, close, saved }: { person: ChurchPerson | null; account?: Account; startAs?: Status; photoUrl?: string; known: string[]; families: string[]; relatives: string[]; isAdmin: boolean; close: () => void; saved: (message: string) => Promise<void> }) {
  const { t } = useLanguage();
  const [form, setForm] = useState({ name: person?.name || (account && !placeholderName(account.name) ? account.name : ''), phone: formatPhone(person?.phone || account?.phone), email: person?.email || account?.email || '', address: person?.address || '', birthday: person?.birthday || '', profession: person?.profession || '', notes: person?.notes || '', family: person?.family || '', status: person?.status || startAs, parking_spot: person?.parking_spot || '', car_type: person?.car_type || '', car_make: person?.car_make || '', car_model: person?.car_model || '', car_plate: person?.car_plate || '' });
  const [ministries, setMinistries] = useState<string[]>(person?.ministries || []);
  const [custom, setCustom] = useState('');
  const [languages, setLanguages] = useState<string[]>(person?.languages || []);
  const [otherLanguage, setOtherLanguage] = useState(() => (person?.languages || []).filter(l => !spoken.includes(l)).join(', '));
  const [speaksOther, setSpeaksOther] = useState(() => (person?.languages || []).some(l => !spoken.includes(l)));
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
      if (up) throw new Error(`${t('No se pudo subir la foto.')} (${up.message})`);
      setPhotoPath(path); setPreview(URL.createObjectURL(blob));
    } catch (e) { setError(e instanceof Error ? e.message : t('No se pudo subir la foto.')); }
    finally { setBusy(false); }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const phone = normalizePhone(form.phone);
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) { setError(t('El teléfono es obligatorio. Para EE. UU. escribe los 10 dígitos.')); return; }
    setBusy(true); setError('');
    const { error: err } = await supabase.rpc('eh_save_person', { p_church: churchId, p_person: { ...form, id: person?.id || null, user_id: account?.user_id || null, phone, ministries, languages: [...languages.filter(l => spoken.includes(l)), ...(speaksOther ? otherLanguage.split(',').map(l => l.trim()).filter(Boolean) : [])], photo_path: photoPath } });
    setBusy(false);
    if (err) { setError(err.message || t('No se pudo guardar.')); return; }
    if (person?.photo_path && person.photo_path !== photoPath) await supabase.storage.from(BUCKET).remove([person.photo_path]);
    await saved(t('Información guardada.')); close();
  };

  const confirm = useConfirm();
  const remove = async () => {
    if (!supabase || !person || !await confirm.ask({ title: t('Eliminar'), message: t('¿Eliminar la información de {name}? Si hay varios administradores, se necesita la aprobación de más de la mitad. No se puede deshacer.', { name: person.name }), confirm: t('Eliminar'), danger: true })) return;
    setBusy(true); setError('');
    const { data: result, error: err } = await supabase.rpc('eh_request_action', { p_church: churchId, p_action: 'delete_record', p_record: person.id });
    setBusy(false);
    if (err) { setError(err.message || t('No se pudo eliminar.')); return; }
    if (result === 'open') { await saved(t('Solicitud enviada. Falta la aprobación de los demás administradores.')); close(); return; }
    if (person.photo_path) await supabase.storage.from(BUCKET).remove([person.photo_path]);
    await saved(t('Persona eliminada.')); close();
  };

  return <Modal title={person?.name || account?.name || t('Nuevo miembro')} close={close} wide>
    {cropper.node}{confirm.node}
    <form onSubmit={save} className="post-form">
      {error && <p className="form-error" role="alert">{t(error)}</p>}
      <div className="photo-row">
        <AvatarButton name={form.name || t('Nuevo miembro')} src={preview} size={96} detail={formatPhone(form.phone) || undefined} />
        <div><label className="button secondary">{preview ? t('Cambiar foto') : t('Poner foto')}<input type="file" accept="image/*" hidden onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
          {preview && <button type="button" className="text-button" onClick={() => { setPhotoPath(''); setPreview(''); }}>{t('Quitar foto')}</button>}</div>
      </div>
      {(person?.user_id || account) && <p className="notice">{t('Tiene cuenta en Entre Hermanos: el nombre y el teléfono se mantienen iguales en los dos lados.')}</p>}
      <label className="field">{t('Nombre completo')}<input required minLength={2} maxLength={80} autoComplete="off" {...field('name')} /></label>
      <div className="filter-row">
        <label className="field">{t('Estado')}<select {...field('status')}>{Object.entries(statusLabels).map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select></label>
        <label className="field">{t('Familia')}<input maxLength={60} list="eh-families" autoComplete="off" placeholder={t('Familia Pérez')} {...field('family')} /><datalist id="eh-families">{families.map(f => <option key={f} value={f} />)}</datalist></label>
      </div>
      {relatives.length > 0 && <p className="notice">{t('En la misma familia:')}{' '}{relatives.join(', ')}.</p>}
      <div className="filter-row">
        <label className="field">{t('Teléfono')}<input required type="tel" inputMode="tel" maxLength={30} autoComplete="off" placeholder="914-555-0123" {...field('phone')} onChange={e => setForm({ ...form, phone: formatPhone(e.target.value) })} /></label>
        <label className="field">{t('Cumpleaños')}<input type="date" {...field('birthday')} /></label>
      </div>
      <label className="field">{t('Dirección')}<input maxLength={200} autoComplete="off" {...field('address')} /></label>
      <div className="filter-row">
        <label className="field">{t('Profesión u oficio')}<input maxLength={80} {...field('profession')} /></label>
        <label className="field">{t('Correo')}<input type="email" maxLength={254} autoComplete="off" {...field('email')} /></label>
      </div>
      <fieldset className="field lang-field"><legend>{t('Idiomas que habla')}</legend>
        <div className="chips">{spoken.map(l => <button type="button" key={l} className="chip" aria-pressed={languages.includes(l)} onClick={() => setLanguages(list => list.includes(l) ? list.filter(x => x !== l) : [...list, l])}>{t(l)}</button>)}
          <button type="button" className="chip" aria-pressed={speaksOther} onClick={() => setSpeaksOther(v => !v)}>{t('Otro')}</button></div>
        {speaksOther && <input maxLength={90} aria-label={t('¿Cuál idioma?')} placeholder={t('¿Cuál idioma?')} value={otherLanguage} onChange={e => setOtherLanguage(e.target.value)} />}
      </fieldset>
      <fieldset className="field lang-field"><legend>{t('Auto y parqueo')}</legend>
        {form.status === 'visitor'
          ? <p className="notice">{t('El parqueo de un visitante se asigna cada día en "Visitantes y parqueo".')}</p>
          : <label className="field">{t('Parqueo fijo')}<input maxLength={10} autoComplete="off" placeholder="12" {...field('parking_spot')} /></label>}
        <div className="filter-row">
          <label className="field">{t('Tipo de auto')}<select {...field('car_type')}><option value="">—</option>{carTypes.map(c => <option key={c} value={c}>{t(c)}</option>)}</select></label>
          <label className="field">{t('Marca')}<input maxLength={40} placeholder="Toyota" {...field('car_make')} /></label>
          <label className="field">{t('Modelo')}<input maxLength={40} placeholder="Corolla" {...field('car_model')} /></label>
          <label className="field">{t('Placa')}<input maxLength={15} autoCapitalize="characters" autoComplete="off" {...field('car_plate')} /></label>
        </div>
      </fieldset>
      <fieldset className="field lang-field"><legend>{t('Qué hace en la iglesia')}</legend>
        <div className="chips">{[...new Set([...suggested, ...known.filter(m => m !== 'Pastor'), ...ministries])].map(m => <button type="button" key={m} className="chip" aria-pressed={ministries.includes(m)} onClick={() => toggle(m)}>{t(m)}</button>)}</div>
        <div className="chip-add"><input maxLength={40} placeholder={t('Otro ministerio')} aria-label={t('Otro ministerio')} value={custom} onChange={e => setCustom(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} />
          <button type="button" className="button secondary" onClick={addCustom}>{t('Agregar')}</button></div>
      </fieldset>
      <label className="field">{t('Notas (opcional)')}<textarea rows={3} maxLength={1000} {...field('notes')} /></label>
      {person && isAdmin && <div className="danger-zone"><button type="button" className="button danger" disabled={busy} onClick={() => void remove()}>{t('Eliminar')}</button></div>}
      <div className="modal-actions sticky"><button type="button" className="button secondary" onClick={close}>{t('Cancelar')}</button><button className="button primary" disabled={busy}>{busy ? t('Guardando…') : t('Guardar')}</button></div>
    </form>
  </Modal>;
}

function PersonDetail({ person, photoUrl, relatives, birthday, close, edit }: { person: ChurchPerson; photoUrl?: string; relatives: string[]; birthday: string; close: () => void; edit: () => void }) {
  const { t } = useLanguage();
  const car = [person.car_type, [person.car_make, person.car_model].filter(Boolean).join(' '), person.car_plate && `${t('Placa')} ${person.car_plate}`].filter(Boolean).join(' · ');
  const rows: [string, React.ReactNode][] = [
    [t('Estado'), t(statusLabels[person.status])],
    [t('Teléfono'), person.phone && <a href={`tel:${person.phone}`}>{formatPhone(person.phone)}</a>],
    [t('Correo'), person.email && <a href={`mailto:${person.email}`}>{person.email}</a>],
    [t('Dirección'), person.address],
    [t('Cumpleaños'), birthday],
    [t('Profesión'), person.profession],
    [t('Familia'), [person.family, ...relatives].filter(Boolean).join(', ')],
    [t('Idiomas'), person.languages.map(l => t(l)).join(', ')],
    [t('Ministerios'), person.ministries.map(m => t(m)).join(', ')],
    [t('Parqueo'), person.parking_spot],
    [t('Vehículo'), car],
    [t('Notas'), person.notes],
  ];
  const filled = rows.filter(([, v]) => !!v);
  return <Modal title={person.name} close={close}>
    <div className="person-detail">
      <div className="detail-top"><span className="roster-photo"><AvatarButton name={person.name} src={photoUrl} size={96} /></span>
        {person.phone && <span className="detail-contact">
          <a className="button secondary" href={`tel:${person.phone}`}><Phone size={18} aria-hidden />{t('Llamar')}</a>
          <a className="button secondary" href={`https://wa.me/${phoneDigits(person.phone)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden />WhatsApp</a>
        </span>}</div>
      {filled.length ? <dl className="detail-list">{filled.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : <p>{t('Sin datos')}</p>}
    </div>
    <div className="modal-actions sticky"><button type="button" className="button secondary" onClick={close}>{t('Cerrar')}</button>
      <button type="button" className="button primary" onClick={edit}><Pencil size={18} aria-hidden />{t('Editar')}</button></div>
  </Modal>;
}

function ImportPeople({ close, done }: { close: () => void; done: (message: string) => Promise<void> }) {
  const { t, locale } = useLanguage();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const read = async (file?: File) => {
    if (!file) return;
    setError(''); setResult(null);
    if (file.size > 2 * 1024 * 1024) { setError(t('El archivo pesa más de 2 MB.')); return; }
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
    } catch { setError(t('No pude leer el archivo. Guárdalo como Excel (.xlsx) o CSV.')); }
    finally { setBusy(false); }
  };

  const send = async () => {
    if (!supabase || !result?.rows.length) return;
    setBusy(true); setError('');
    const { data, error: err } = await supabase.rpc('eh_import_people', { p_church: churchId, p_rows: result.rows });
    setBusy(false);
    if (err) { setError(err.message || t('No se pudo importar.')); return; }
    const r = data as { added: number; updated: number; skipped: number };
    await done(t('Importación lista: {added} nuevos, {updated} completados, {skipped} sin cambios.', r)); close();
  };

  const template = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([templateCsv(locale)], { type: 'text/csv;charset=utf-8' })); a.download = locale === 'en' ? 'members-template.csv' : 'plantilla-miembros.csv'; a.click(); URL.revokeObjectURL(a.href); };

  return <Modal title={t('Importar desde Excel')} close={close} wide>
    <ol className="import-steps">
      <li>{t('Descarga la plantilla y llénala en Excel, o usa tu propio archivo. El nombre y el teléfono son obligatorios.')}</li>
      <li>{t('Las fechas van como mes/día/año. Los ministerios se separan con punto y coma.')}</li>
      <li>{t('No duplica ni borra: a quien ya existe solo le llena lo que le faltaba.')}</li>
    </ol>
    <button type="button" className="button secondary" onClick={template}><Download size={18} aria-hidden />{t('Descargar plantilla')}</button>
    <label className="field">{t('Tu archivo (.xlsx o .csv)')}<input type="file" accept=".xlsx,.csv" onChange={e => { void read(e.target.files?.[0]); e.target.value = ''; }} /></label>
    {error && <p className="form-error" role="alert">{t(error)}</p>}
    {result && <>
      <p className="notice" role="status">{t('{n} personas listas para importar.', { n: result.rows.length })}</p>
      {result.rows.length > 0 && <div className="import-preview"><table><thead><tr><th>{t('Nombre')}</th><th>{t('Teléfono')}</th><th>{t('Familia')}</th><th>{t('Ministerios')}</th></tr></thead>
        <tbody>{result.rows.slice(0, 5).map((r, i) => <tr key={i}><td>{r.name}</td><td>{formatPhone(r.phone)}</td><td>{r.family}</td><td>{r.ministries.join(', ')}</td></tr>)}</tbody></table></div>}
      {result.problems.length > 0 && <ul className="import-problems">{result.problems.slice(0, 8).map((p, i) => <li key={i}>{t(p.text, p.values)}</li>)}{result.problems.length > 8 && <li>{t('…y {n} más.', { n: result.problems.length - 8 })}</li>}</ul>}
    </>}
    <div className="modal-actions"><button type="button" className="button secondary" onClick={close}>{t('Cancelar')}</button>
      <button type="button" className="button primary" disabled={busy || !result?.rows.length} onClick={() => void send()}>{busy ? t('Un momento…') : t('Importar {n}', { n: result?.rows.length || '' })}</button></div>
  </Modal>;
}

/** Aviso de cuentas de Entre Hermanos que todavía no tienen ficha. No se muestra si no falta nadie. */
export function MissingAccounts({ missing, pick, done }: { missing: Account[]; pick: (a: Account) => void; done: () => Promise<void> }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!missing.length) return null;
  const ready = missing.filter(a => a.phone && !placeholderName(a.name));
  const add = async () => {
    if (!supabase) return;
    setBusy(true); setError('');
    const { error: err } = await supabase.rpc('eh_sync_accounts', { p_church: churchId, p_users: missing.map(a => a.user_id) });
    if (err) setError(err.message || t('No se pudo sincronizar.')); else await done();
    setBusy(false);
  };
  return <div className="sync-alert" role="alert">
    <AlertTriangle size={24} aria-hidden />
    <div><strong>{t(missing.length === 1 ? '1 persona tiene cuenta y no está en Miembros' : '{n} personas tienen cuenta y no están en Miembros', { n: missing.length })}</strong>
      <span>{t('Toca un nombre para completar sus datos y agregarla.')}</span>
      <span className="sync-names">{missing.map(a => <button type="button" className="chip" key={a.user_id} onClick={() => pick(a)}>{a.name}{!a.phone && <small>{t('falta teléfono')}</small>}</button>)}</span>
      {error && <span className="field-error">{t(error)}</span>}</div>
    {ready.length > 0 && <button type="button" className="button primary" disabled={busy} onClick={() => void add()}>{busy ? t('Agregando…') : t('Agregar los que tienen teléfono ({n})', { n: ready.length })}</button>}
  </div>;
}

/** Directorio interno de la iglesia. El servidor solo lo entrega al administrador y a editores. */
export function ChurchPeople({ isAdmin, accounts, changed, pick, picked }: { isAdmin: boolean; accounts: Account[]; changed: () => Promise<void>; pick: Account | null; picked: () => void }) {
  const { t, locale } = useLanguage();
  const [people, setPeople] = useState<ChurchPerson[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [viewing, setViewing] = useState<ChurchPerson | null>(null);
  const [editing, setEditing] = useState<{ person: ChurchPerson | null; account?: Account } | null>(null);
  const [importing, setImporting] = useState(false);
  const [query, setQuery] = useState('');
  const [ministry, setMinistry] = useState('');
  const [view, setView] = useState<'all' | Status | 'birthday'>('all');
  const [section, setSection] = useState<'list' | 'parking'>('list');
  const [loading, setLoading] = useState(true);
  const [pageSize, setPageSize] = useState(50);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase.from('eh_people').select('id,user_id,name,photo_path,phone,email,address,birthday,profession,ministries,notes,status,family,parking_spot,car_type,car_make,car_model,car_plate,languages').eq('church_id', churchId).order('name').limit(2000);
    setLoading(false);
    if (err) { setError(t('No pudimos cargar los miembros. Revisa tu conexión y vuelve a intentarlo.')); return; }
    const rows = (data || []) as ChurchPerson[];
    setPeople(rows); setError('');
    const paths = rows.map(p => p.photo_path).filter((p): p is string => !!p);
    if (!paths.length) return;
    const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
    setPhotos(Object.fromEntries((signed || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl])));
  }, []);
  // Se vuelve a cargar cuando cambian las cuentas (por ejemplo, al sincronizar).
  useEffect(() => { void load(); }, [load, accounts]);
  useLive(load);
  const saved = async (m: string) => { await load(); await changed(); setMessage(m); };

  const month = new Date().getMonth() + 1;
  const views: [typeof view, string, (p: ChurchPerson) => boolean][] = [
    ['all', t('Todos'), () => true],
    ['member', t('Activos'), p => p.status === 'member'],
    ['visitor', t('Visitantes'), p => p.status === 'visitor'],
    ['inactive', t('Inactivos'), p => p.status === 'inactive'],
    ['birthday', t('Cumplen este mes'), p => !!p.birthday && Number(p.birthday.slice(5, 7)) === month],
  ];
  const known = [...new Set(people.flatMap(p => p.ministries))].sort((a, b) => a.localeCompare(b, 'es'));
  const families = [...new Set(people.map(p => p.family).filter((f): f is string => !!f))].sort((a, b) => a.localeCompare(b, 'es'));
  const account = (id: string | null) => id ? accounts.find(a => a.user_id === id) : undefined;
  const photoOf = (p: ChurchPerson) => (p.photo_path && photos[p.photo_path]) || account(p.user_id)?.photo_url || undefined;
  const q = normalize(query);
  useEffect(() => { setPageSize(50); }, [query, ministry, view]);
  const match = views.find(v => v[0] === view)![2];
  const matched = people.filter(p => match(p) && (!ministry || p.ministries.includes(ministry)) && (!q || normalize(`${p.name} ${p.phone || ''} ${formatPhone(p.phone)} ${p.profession || ''} ${p.address || ''} ${p.family || ''} ${p.car_plate || ''} ${p.car_make || ''} ${p.car_model || ''} ${p.parking_spot || ''} ${p.ministries.join(' ')} ${p.languages.join(' ')}`).includes(q)));
  const shown = matched.slice(0, pageSize);
  // Las cuentas sin ficha también se ven en la lista, marcadas.
  const pending = view === 'all' && !ministry && !loading && !error ? accounts.filter(a => a.status === 'approved' && !people.some(p => p.user_id === a.user_id) && (!q || normalize(`${a.name} ${a.phone || ''}`).includes(q))) : [];
  const birthdayText = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' });
  const current = editing?.person || null;
  // Si ya la habían escrito a mano, se completa esa ficha en vez de crear otra.
  const openAccount = useCallback((a: Account) => {
    const same = people.filter(p => !p.user_id && ((!!a.email && p.email === a.email.toLowerCase()) || normalize(p.name) === normalize(a.name)));
    setEditing({ person: same.length === 1 ? same[0] : null, account: a });
  }, [people]);
  useEffect(() => { if (pick && !loading) { openAccount(pick); picked(); } }, [pick, loading, openAccount, picked]);

  return <section className="admin-card">
    <div className="card-head"><div><h2>{t('Miembros ({n})', { n: people.length })}</h2><p>{t('Información privada de la iglesia. Solo la ven el administrador y los editores.')}</p></div>
      <div className="admin-actions"><button className="button secondary" onClick={() => setImporting(true)}><FileSpreadsheet size={20} aria-hidden />{t('Importar Excel')}</button>
        <button className="button primary" onClick={() => setEditing({ person: null })}><Plus size={20} aria-hidden />{t('Agregar')}</button></div></div>
    {error && <p className="form-error" role="alert">{t(error)}</p>}{message && <p className="notice" role="status">{t(message)}</p>}
    <div className="seg big" role="group" aria-label={t('Ver')}>
      <button type="button" aria-pressed={section === 'list'} onClick={() => setSection('list')}>{t('Directorio')}</button>
      <button type="button" aria-pressed={section === 'parking'} onClick={() => setSection('parking')}>{t('Visitantes y parqueo')}</button>
    </div>
    {section === 'parking' ? <VisitorParking people={people} reload={load} /> : <>
    <div className="chips" role="group" aria-label={t('Ver')}>{views.map(([id, label, test]) => <button type="button" key={id} className="chip" aria-pressed={view === id} onClick={() => setView(id)}>{t(label)} · {people.filter(test).length}</button>)}</div>
    <div className="filter-row">
      <label className="field">{t('Buscar')}<input type="search" placeholder={t('Nombre, teléfono, familia, placa o parqueo')} value={query} onChange={e => setQuery(e.target.value)} /></label>
      <label className="field">{t('Ministerio')}<select value={ministry} onChange={e => setMinistry(e.target.value)}><option value="">{t('Todos')}</option>{known.map(m => <option key={m} value={m}>{t(m)}</option>)}</select></label>
    </div>
    <ul className="roster">{shown.map(p => <li key={p.id}>
      <span className="roster-photo"><AvatarButton name={p.name} src={photoOf(p)} size={48} detail={[formatPhone(p.phone), p.family].filter(Boolean).join(' · ') || undefined} /></span>
      <button type="button" className="roster-main" onClick={() => setViewing(p)}>
        <span className="roster-name"><strong>{p.name}</strong><small>{[p.family, p.profession, view === 'birthday' && p.birthday ? birthdayText(p.birthday) : formatPhone(p.phone)].filter(Boolean).join(' · ') || t('Sin datos')}</small></span>
        <span className="roster-tags">{p.status !== 'member' && <em className="tag pending">{t(statusLabels[p.status])}</em>}{p.parking_spot && <em className="tag account">P {p.parking_spot}</em>}{p.ministries.slice(0, 3).map(m => <em className="tag" key={m}>{t(m)}</em>)}{p.user_id && <em className="tag account">{t('Con cuenta')}</em>}</span>
      </button>
      {p.phone && <span className="roster-actions">
        <a href={`tel:${p.phone}`} aria-label={t('Llamar a {name}', { name: p.name })}><Phone size={18} aria-hidden /></a>
        <a href={`https://wa.me/${phoneDigits(p.phone)}`} target="_blank" rel="noopener noreferrer" aria-label={t('WhatsApp a {name}', { name: p.name })}><MessageCircle size={18} aria-hidden /></a>
      </span>}
    </li>)}
    {pending.map(a => <li key={a.user_id} className="pending-row"><span className="roster-photo"><AvatarButton name={a.name} src={a.photo_url} size={48} /></span><button type="button" className="roster-main" onClick={() => openAccount(a)}>
      <span className="roster-name"><strong>{a.name}</strong><small>{formatPhone(a.phone) || a.email || t('Sin teléfono')}</small></span>
      <span className="roster-tags"><em className="tag pending">{t('Sin ficha')}</em><em className="tag add">{t('+ Agregar')}</em></span></button></li>)}</ul>
    {matched.length > shown.length && <button type="button" className="button secondary show-more" onClick={() => setPageSize(pageSize + 50)}>{t('Ver más ({n})', { n: matched.length - shown.length })}</button>}
    {!loading && !error && shown.length + pending.length === 0 && <p>{!people.length ? t('Todavía no hay nadie. Toca "Agregar" o importa tu Excel.') : q || ministry ? t('No hay personas con esa búsqueda.') : t('No hay nadie en esta lista.')}</p>}
    </>}
    {importing && <ImportPeople close={() => setImporting(false)} done={saved} />}
    {viewing && !editing && (() => { const v = people.find(p => p.id === viewing.id) || viewing; return <PersonDetail person={v} photoUrl={photoOf(v)} birthday={v.birthday ? birthdayText(v.birthday) : ''}
      relatives={v.family ? people.filter(p => p.id !== v.id && p.family === v.family).map(p => p.name) : []} close={() => setViewing(null)} edit={() => { setEditing({ person: v }); setViewing(null); }} />; })()}
    {editing && <PersonForm key={current?.id || editing.account?.user_id || 'new'} person={current} account={editing.account} startAs={section === 'parking' || view === 'visitor' ? 'visitor' : 'member'} photoUrl={current ? photoOf(current) : undefined} known={known} families={families}
      relatives={current?.family ? people.filter(p => p.id !== current.id && p.family === current.family).map(p => p.name) : []} isAdmin={isAdmin} close={() => setEditing(null)} saved={saved} />}
  </section>;
}
