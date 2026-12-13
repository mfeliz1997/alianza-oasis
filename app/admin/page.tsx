'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ClipboardList, Eye, EyeOff, History, KeyRound, Mail, Users } from 'lucide-react';
import { ChurchPeople, MissingAccounts } from '@/components/entre-hermanos/church-people';
import { MembershipAccess } from '@/components/entre-hermanos/membership-access';
import { PhotoDropzone } from '@/components/entre-hermanos/photo-dropzone';
import { ZonePicker } from '@/components/entre-hermanos/zone-picker';
import { usePhotoCropper } from '@/components/entre-hermanos/photo-cropper';
import { Modal } from '@/components/entre-hermanos/modal';
import { PostsAdmin, RegistrationsAdmin } from '@/components/entre-hermanos/posts-admin';
import { AuditAdmin } from '@/components/entre-hermanos/audit-admin';
import { MessagesAdmin } from '@/components/entre-hermanos/messages-admin';
import { useRemoteDirectory } from '@/lib/entre-hermanos/use-remote-directory';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { categories, initials, normalizePhone, phoneDigits } from '@/lib/entre-hermanos/directory';

type Person = { user_id: string; name: string; phone: string | null; photo_url: string | null; email: string | null; role: string; status: string; requested_at: string };
type Service = { user_id: string; photos?: string[]; languages?: ('es' | 'en')[]; category: string; title: string; description: string; zone: string; published: boolean; availability: string; phone_is_whatsapp: boolean };
type Invite = { id: string; label: string | null; phone: string | null; uses: number; max_uses: number; expires_at: string; revoked_at: string | null };

const roleNames: Record<string, string> = { admin: 'Administrador', editor: 'Editor', viewer: 'Solo ver', member: 'Miembro' };
const statusNames: Record<string, string> = { approved: 'Activo', pending: 'Pendiente', rejected: 'Rechazado', suspended: 'Desactivado' };
const inviteLink = (code: string) => { const url = new URL('/entre-hermanos', window.location.origin); url.searchParams.set('invite', code); return url.toString(); };
const inviteMessage = (name: string, code: string) => `${name ? `Hola ${name}. ` : 'Hola. '}Te invito a Entre Hermanos, los servicios de nuestra iglesia. Toca este enlace y entras directo: ${inviteLink(code)}\nTu código es: ${code}`;
const validPhone = (v: string) => !v.trim() || /^\+[1-9]\d{7,14}$/.test(normalizePhone(v));

// Reduce la foto a 600 px antes de subirla.
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return await new Promise((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(new Error('Foto no válida.')), 'image/jpeg', 0.85));
}

function Avatar({ person, size = 56 }: { person: { name: string; photo_url: string | null }; size?: number }) {
  return <span className="avatar" style={{ width: size, height: size }} aria-hidden="true">{person.photo_url ? <img src={person.photo_url} alt="" /> : initials(person.name)}</span>;
}

function EditPerson({ person, service, canEdit, isAdmin, close, saved }: { person: Person; service?: Service; canEdit: boolean; isAdmin: boolean; close: () => void; saved: () => Promise<void> }) {
  const [name, setName] = useState(person.name);
  const [phone, setPhone] = useState(person.phone || '');
  const [photo, setPhoto] = useState(person.photo_url || '');
  const [hasService, setHasService] = useState(!!service);
  const [category, setCategory] = useState(service?.category || categories[0]);
  const [title, setTitle] = useState(service?.title || '');
  const [description, setDescription] = useState(service?.description || '');
  const [zone, setZone] = useState(service?.zone || '');
  const [photos, setPhotos] = useState<string[]>(service?.photos || []);
  const [languages, setLanguages] = useState<('es' | 'en')[]>(service?.languages?.length ? service.languages : ['es']);
  const [published, setPublished] = useState(service?.published ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cropper = usePhotoCropper();
  const upload = async (original?: File) => {
    if (!original || !supabase) return;
    const file = await cropper.ask(original, true);
    if (!file) return;
    setBusy(true); setError('');
    try {
      const path = `${person.user_id}/${crypto.randomUUID()}.jpg`;
      const { error: up } = await supabase.storage.from('eh-photos').upload(path, await shrink(file), { contentType: 'image/jpeg' });
      if (up) throw new Error('No se pudo subir la foto.');
      setPhoto(supabase.storage.from('eh-photos').getPublicUrl(path).data.publicUrl);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo subir la foto.'); }
    finally { setBusy(false); }
  };
  const removeService = async () => {
    if (!supabase || !window.confirm(`¿Eliminar el servicio de ${person.name}? La persona sigue con acceso.`)) return;
    setBusy(true); setError('');
    const { error: err } = await supabase.rpc('eh_admin_delete_service', { p_church: churchId, p_user: person.user_id });
    setBusy(false);
    if (err) { setError(err.message || 'No se pudo eliminar.'); return; }
    await saved(); close();
  };
  const removePerson = async () => {
    if (!supabase || !window.confirm(`¿Eliminar a ${person.name} por completo? Se borran su acceso, su perfil y su servicio. No se puede deshacer.`)) return;
    setBusy(true); setError('');
    const { error: err } = await supabase.rpc('eh_admin_delete_member', { p_church: churchId, p_user: person.user_id });
    setBusy(false);
    if (err) { setError(err.message || 'No se pudo eliminar.'); return; }
    await saved(); close();
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !canEdit) return;
    if (!validPhone(phone)) { setError('Revisa el teléfono. Para EE. UU. escribe los 10 dígitos.'); return; }
    setBusy(true); setError('');
    const svc = hasService ? { category, title, description, zone, offering: published, phoneIsWhatsApp: true, photos, languages } : null;
    const { error: err } = await supabase.rpc('eh_admin_update_member', { p_church: churchId, p_user: person.user_id, p_name: name, p_phone: phone.trim() ? normalizePhone(phone) : null, p_photo: photo || null, p_service: svc });
    setBusy(false);
    if (err) { setError(err.message || 'No se pudo guardar.'); return; }
    await saved(); close();
  };
  return <Modal title={canEdit ? 'Editar persona' : 'Ver persona'} close={close}>
    {cropper.node}
    <form onSubmit={save}>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="photo-row"><Avatar person={{ name, photo_url: photo || null }} size={96} />
        {canEdit && <div><label className="button secondary">Cambiar foto<input type="file" accept="image/*" hidden onChange={e => void upload(e.target.files?.[0])} /></label>{photo && <button type="button" className="text-button" onClick={() => setPhoto('')}>Quitar foto</button>}</div>}</div>
      <label className="field">Nombre<input required maxLength={80} disabled={!canEdit} value={name} onChange={e => setName(e.target.value)} /></label>
      <label className="field">Teléfono<input type="tel" inputMode="tel" maxLength={30} disabled={!canEdit} value={phone} onChange={e => setPhone(e.target.value)} placeholder="914 555 0123" /></label>
      {person.email && <p className="notice">Correo de la cuenta: {person.email}</p>}
      <label className="check-label"><input type="checkbox" disabled={!canEdit} checked={hasService} onChange={e => setHasService(e.target.checked)} />Tiene un servicio en el directorio</label>
      {hasService && <>
        <label className="field">Oficio<select disabled={!canEdit} value={category} onChange={e => setCategory(e.target.value)}>{[...new Set([...categories, category])].map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="field">Nombre del servicio<input minLength={5} maxLength={100} required disabled={!canEdit} value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label className="field">Qué trabajos realiza<textarea rows={4} minLength={20} maxLength={600} required disabled={!canEdit} value={description} onChange={e => setDescription(e.target.value)} /></label>
        <div className="field">Ciudad o zona (puedes poner varias)<ZonePicker value={zone} onChange={setZone} disabled={!canEdit} /></div>
        <fieldset className="field lang-field"><legend>Idiomas que habla</legend><div className="lang-options">{(['es', 'en'] as const).map(l => { const on = languages.includes(l); return <button type="button" key={l} role="checkbox" aria-checked={on} className={on ? 'on' : ''} disabled={!canEdit} onClick={() => setLanguages(on ? (languages.length > 1 ? languages.filter(x => x !== l) : languages) : [...languages, l])}>{l === 'es' ? 'Español' : 'English'}</button>; })}</div></fieldset>
        <div className="field">Fotos del servicio<PhotoDropzone photos={photos} onChange={setPhotos} folder={person.user_id} disabled={!canEdit} /></div>
        <label className="check-label"><input type="checkbox" disabled={!canEdit} checked={published} onChange={e => setPublished(e.target.checked)} />Mostrar en el directorio</label>
      </>}
      {canEdit && <div className="danger-zone">
        {service && <button type="button" className="button danger" disabled={busy} onClick={() => void removeService()}>Eliminar servicio</button>}
        {isAdmin && person.role !== 'admin' && <button type="button" className="button danger" disabled={busy} onClick={() => void removePerson()}>Eliminar persona</button>}
      </div>}
      <div className="modal-actions"><button type="button" className="button secondary" onClick={close}>{canEdit ? 'Cancelar' : 'Cerrar'}</button>{canEdit && <button className="button primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>}</div>
    </form>
  </Modal>;
}

type Tab = 'posts' | 'registrations' | 'messages' | 'church' | 'people' | 'audit';
// El menú del panel: cada opción dice quién puede verla (el servidor lo vuelve a comprobar).
const tabs: { id: Tab; label: string; icon: typeof Users; show: 'all' | 'edit' | 'admin' }[] = [
  { id: 'posts', label: 'Eventos y anuncios', icon: CalendarDays, show: 'all' },
  { id: 'registrations', label: 'Registros', icon: ClipboardList, show: 'all' },
  { id: 'messages', label: 'Mensajes', icon: Mail, show: 'all' },
  { id: 'church', label: 'Hermanos', icon: Users, show: 'edit' },
  { id: 'people', label: 'Cuentas y accesos', icon: KeyRound, show: 'all' },
  { id: 'audit', label: 'Auditoría', icon: History, show: 'admin' },
];

export default function AdminPage() {
  const remote = useRemoteDirectory();
  const myRole = remote.member?.status === 'approved' ? remote.member.role : 'member';
  const allowed = ['admin', 'editor', 'viewer'].includes(myRole);
  const canEdit = myRole === 'admin' || myRole === 'editor';
  const isAdmin = myRole === 'admin';
  const [people, setPeople] = useState<Person[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  // Cuentas que ya tienen ficha en Hermanos (null = no se sabe, no se avisa).
  const [linked, setLinked] = useState<string[] | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Person | null>(null);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [created, setCreated] = useState<{ code: string; name: string; phone: string } | null>(null);
  const [staff, setStaff] = useState({ name: '', email: '', password: '', role: 'editor' });
  const [showPass, setShowPass] = useState(false);
  const [tab, setTab] = useState<Tab>('posts');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    if (!supabase) return;
    const [p, s, i] = await Promise.all([
      supabase.rpc('eh_admin_people', { p_church: churchId }),
      supabase.from('eh_services').select('user_id,photos,languages,category,title,description,zone,published,availability,phone_is_whatsapp').eq('church_id', churchId),
      supabase.from('eh_invitations').select('id,label,phone,uses,max_uses,expires_at,revoked_at').eq('church_id', churchId).order('created_at', { ascending: false }),
    ]);
    if (p.error || s.error || i.error) throw new Error('No pudimos cargar la lista. Inténtalo de nuevo.');
    const l = await supabase.from('eh_people').select('user_id').eq('church_id', churchId).not('user_id', 'is', null).limit(2000);
    setPeople(p.data || []); setServices(s.data || []); setInvites(i.data || []);
    setLinked(l.error ? null : l.data.map(x => x.user_id as string));
  }, []);
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); setMessage(''); try { await action(); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar la acción.'); } finally { setBusy(false); } };
  useEffect(() => { if (allowed) void run(load); }, [allowed, load]);
  const shown = useMemo(() => { const q = query.trim().toLowerCase(); return people.filter(p => !q || `${p.name} ${p.phone || ''} ${p.email || ''}`.toLowerCase().includes(q)); }, [people, query]);
  const missing = canEdit && linked ? people.filter(p => p.status === 'approved' && !linked.includes(p.user_id)) : [];
  const activeInvites = invites.filter(i => !i.revoked_at && i.uses < i.max_uses && new Date(i.expires_at).getTime() > Date.now());
  const rpc = (fn: string, args: Record<string, unknown>, fail: string) => run(async () => { const { error: err } = await supabase!.rpc(fn, args); if (err) throw new Error(err.message || fail); await load(); await remote.reload(); });

  const top = null;

  if (!supabase) return <>{top}<main className="directory-main"><p className="form-error">Falta conectar Supabase (.env.local).</p></main></>;
  if (!remote.ready) return <div className="loading">Cargando…</div>;
  if (!remote.user || remote.user.is_anonymous) return <>{top}<main className="directory-main gate-main"><section className="gate-panel"><h1>Entrar al panel</h1><MembershipAccess user={null} refresh={remote.reload} /></section></main></>;
  if (!allowed) return <>{top}<main className="directory-main gate-main"><section className="gate-panel"><h1>Sin permiso</h1><p>Tu cuenta no tiene acceso al panel. Pide al administrador que te asigne un rol.</p><MembershipAccess user={remote.user} refresh={remote.reload} /><a className="button secondary" href="/">Volver al directorio</a></section></main></>;

  return <>{top}
    <main className="directory-main admin-main">
      <nav className="admin-nav" aria-label="Secciones del panel">{tabs.filter(x => x.show === 'all' || (x.show === 'edit' ? canEdit : isAdmin)).map(({ id, label, icon: Icon }) =>
        <button type="button" key={id} aria-current={tab === id ? 'page' : undefined} onClick={e => { setTab(id); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }}><Icon size={18} aria-hidden />{label}{id === 'church' && missing.length > 0 && <em className="nav-count" aria-label={`${missing.length} sin ficha`}>{missing.length}</em>}</button>)}</nav>
      <section className="intro"><h1>Administración</h1>
        <p>Tu rol: <strong>{roleNames[myRole]}</strong>. {isAdmin ? 'Puedes hacerlo todo.' : canEdit ? 'Puedes publicar eventos y anuncios, editar hermanos y accesos.' : 'Solo puedes ver la información.'}</p>
        <div className="admin-actions"><a className="button secondary" href="/entre-hermanos">Ver el directorio</a><button className="button secondary" onClick={() => void supabase?.auth.signOut()}>Salir</button></div>
      </section>
      {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="notice" role="status">{message}</p>}

      {(tab === 'church' || tab === 'people') && <MissingAccounts missing={missing} done={async () => { await load(); setMessage('Hermanos actualizado.'); }} />}
      {tab === 'church' && canEdit && <ChurchPeople isAdmin={isAdmin} accounts={people} changed={load} />}
      {tab === 'registrations' && <RegistrationsAdmin />}
      {tab === 'messages' && <MessagesAdmin canEdit={canEdit} />}
      {tab === 'audit' && isAdmin && <AuditAdmin />}
      {tab === 'posts' && <PostsAdmin canEdit={canEdit} />}
      {tab === 'people' && <>
      {canEdit && <section className="admin-card"><h2>Agregar una persona</h2>
        <p>Escribe su nombre y crea su código. Ella lo escribe una sola vez y entra. Sirve una vez y vence en 14 días.</p>
        <form onSubmit={e => { e.preventDefault(); if (!validPhone(newPhone)) { setError('Revisa el teléfono.'); return; } void run(async () => {
          const phone = newPhone.trim() ? normalizePhone(newPhone) : null;
          const { data, error: err } = await supabase!.rpc('eh_create_invite_code', { p_church: churchId, p_label: newName.trim(), p_phone: phone });
          if (err) throw new Error(err.message || 'No se pudo crear el código.');
          setCreated({ code: data[0].code, name: newName.trim(), phone: newPhone }); setNewName(''); setNewPhone(''); await load();
        }); }}>
          <label className="field">Nombre<input required maxLength={80} value={newName} onChange={e => setNewName(e.target.value)} /></label>
          <label className="field">Teléfono (opcional)<input type="tel" inputMode="tel" maxLength={30} value={newPhone} onChange={e => setNewPhone(e.target.value)} /></label>
          <button className="button primary" disabled={busy}>Crear código</button>
        </form>
        {created && <div className="invitation-result"><p>Código para {created.name || 'la persona'}. Envíalo ahora: no se vuelve a mostrar.</p><code>{created.code}</code>
          <a className="button primary" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${phoneDigits(created.phone)}?text=${encodeURIComponent(inviteMessage(created.name, created.code))}`}>Enviar por WhatsApp</a>
          <button className="button secondary" onClick={() => void navigator.clipboard.writeText(created.code).then(() => setMessage('Código copiado.'))}>Copiar código</button>
          <button className="button secondary" onClick={() => void navigator.clipboard.writeText(inviteLink(created.code)).then(() => setMessage('Enlace copiado.'))}>Copiar enlace</button></div>}
      </section>}

      {isAdmin && <section className="admin-card"><h2>Agregar al equipo</h2>
        <p>Crea una cuenta con correo y contraseña para alguien que ayudará a administrar. Elige qué puede hacer.</p>
        <form onSubmit={e => { e.preventDefault(); void run(async () => {
          const { data, error: err } = await supabase!.functions.invoke('admin-create-user', { body: { church: churchId, ...staff } });
          if (err || data?.error) { let msg = data?.error as string | undefined; try { msg = msg || (await (err as { context?: Response }).context?.json())?.error; } catch { /* sin detalle */ } throw new Error(msg || 'No se pudo crear la cuenta.'); }
          setMessage(`Cuenta creada para ${staff.name}. Ya puede entrar en /admin con su correo y contraseña.`);
          setStaff({ name: '', email: '', password: '', role: staff.role }); await load();
        }); }}>
          <label className="field">Nombre<input required maxLength={80} value={staff.name} onChange={e => setStaff({ ...staff, name: e.target.value })} /></label>
          <label className="field">Correo<input type="email" required maxLength={254} autoComplete="off" value={staff.email} onChange={e => setStaff({ ...staff, email: e.target.value })} /></label>
          <label className="field" htmlFor="staff-password">Contraseña (mínimo 8 caracteres)</label>
          <div className="password-box"><input id="staff-password" type={showPass ? 'text' : 'password'} required minLength={8} maxLength={72} autoComplete="new-password" value={staff.password} onChange={e => setStaff({ ...staff, password: e.target.value })} /><button type="button" className="eye-button" aria-label={showPass ? 'Ocultar contraseña' : 'Ver contraseña'} aria-pressed={showPass} onClick={() => setShowPass(v => !v)}>{showPass ? <EyeOff size={24} /> : <Eye size={24} />}</button></div>
          <label className="field">Qué puede hacer<select value={staff.role} onChange={e => setStaff({ ...staff, role: e.target.value })}>
            <option value="viewer">Solo ver — mira las personas, no cambia nada</option>
            <option value="editor">Editor — publica anuncios y edita hermanos y accesos</option>
            </select></label>
          <button className="button primary" disabled={busy}>Crear cuenta</button>
        </form></section>}

      <section className="admin-card"><h2>Personas ({people.length})</h2>
        <label className="field">Buscar<input type="search" placeholder="Nombre, teléfono o correo" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <div className="people-list">{shown.map(p => {
          const mine = p.user_id === remote.user?.id;
          return <article className="person-row" key={p.user_id}>
            <Avatar person={p} />
            <div className="person-info"><strong>{p.name}{mine && ' (tú)'}</strong><span>{p.phone || 'Sin teléfono'}{p.email ? ` · ${p.email}` : ''}</span>
              {services.find(s => s.user_id === p.user_id)?.title && <span>{services.find(s => s.user_id === p.user_id)!.category}: {services.find(s => s.user_id === p.user_id)!.title}</span>}</div>
            <div className="person-tags"><span className={`tag ${p.status}`}>{statusNames[p.status] || p.status}</span>
              {isAdmin && !mine ? <select aria-label={`Rol de ${p.name}`} value={p.role} disabled={busy} onChange={e => void rpc('eh_set_role', { p_church: churchId, p_user: p.user_id, p_role: e.target.value }, 'No se pudo cambiar el rol.')}>{Object.entries(roleNames).filter(([v]) => v !== 'admin').map(([v, l]) => <option key={v} value={v} disabled={v !== 'member' && v !== p.role && !p.email}>{l}{v !== 'member' && !p.email ? ' (necesita cuenta con correo)' : ''}</option>)}</select> : <span className="tag">{roleNames[p.role] || p.role}</span>}</div>
            <div className="person-actions"><button className="button secondary" onClick={() => setEditing(p)}>{canEdit ? 'Editar' : 'Ver'}</button>
              {canEdit && !mine && p.role !== 'admin' && (p.status === 'approved'
                ? <button className="button secondary" disabled={busy} onClick={() => void rpc('eh_review_membership', { p_church: churchId, p_user: p.user_id, p_status: 'suspended' }, 'No se pudo desactivar.')}>Desactivar</button>
                : <button className="button primary" disabled={busy} onClick={() => void rpc('eh_review_membership', { p_church: churchId, p_user: p.user_id, p_status: 'approved' }, 'No se pudo activar.')}>Activar</button>)}</div>
          </article>; })}
          {shown.length === 0 && <p>No hay personas con esa búsqueda.</p>}</div>
      </section>

      <section className="admin-card"><h2>Códigos sin usar ({activeInvites.length})</h2>
        {activeInvites.length === 0 && <p>No hay códigos pendientes.</p>}
        {activeInvites.map(i => <div className="person-row" key={i.id}><div className="person-info"><strong>{i.label || 'Sin nombre'}</strong><span>Vence el {new Date(i.expires_at).toLocaleDateString('es')}{i.phone ? ` · ${i.phone}` : ''}</span></div>
          {canEdit && <button className="button secondary" disabled={busy} onClick={() => void rpc('eh_revoke_invitation', { p_id: i.id }, 'No se pudo anular.')}>Anular código</button>}</div>)}
      </section>
      </>}
    </main>
    {editing && <EditPerson person={editing} service={services.find(s => s.user_id === editing.user_id)} isAdmin={isAdmin} canEdit={canEdit && (isAdmin || !['admin', 'editor'].includes(editing.role))} close={() => setEditing(null)} saved={async () => { await load(); await remote.reload(); setMessage('Cambios guardados.'); }} />}
  </>;
}
