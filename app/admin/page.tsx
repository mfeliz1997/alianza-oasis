'use client';

import { useLive } from '@/lib/use-live';
import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Eye, EyeOff, History, KeyRound, Mail, UserPlus } from 'lucide-react';
import { useConfirm } from '@/components/entre-hermanos/confirm';
import { ChangePasswordButton } from '@/components/entre-hermanos/password';
import { ApprovalsAdmin } from '@/components/entre-hermanos/approvals-admin';
import { AvatarButton } from '@/components/entre-hermanos/avatar-button';
import { MembershipAccess } from '@/components/entre-hermanos/membership-access';
import { PhotoDropzone } from '@/components/entre-hermanos/photo-dropzone';
import { ZonePicker } from '@/components/entre-hermanos/zone-picker';
import { usePhotoCropper } from '@/components/entre-hermanos/photo-cropper';
import { Modal } from '@/components/entre-hermanos/modal';
import { InstallApp } from '@/components/entre-hermanos/install-app';
import { translate } from '@/lib/entre-hermanos/i18n';
import { Fold } from '@/components/entre-hermanos/fold';
import { PostsAdmin } from '@/components/entre-hermanos/posts-admin';
import { AuditAdmin } from '@/components/entre-hermanos/audit-admin';
import { MessagesAdmin } from '@/components/entre-hermanos/messages-admin';
import { useRemoteDirectory } from '@/lib/entre-hermanos/use-remote-directory';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { isOwnerEmail } from '@/lib/entre-hermanos/owner';
import { categories, normalize, normalizePhone, phoneDigits, formatPhone } from '@/lib/entre-hermanos/directory';

type Person = { user_id: string; name: string; phone: string | null; photo_url: string | null; email: string | null; role: string; status: string; requested_at: string };
type Service = { user_id: string; photos?: string[]; languages?: ('es' | 'en')[]; category: string; title: string; description: string; zone: string; published: boolean; availability: string; phone_is_whatsapp: boolean };
type Invite = { id: string; label: string | null; phone: string | null; uses: number; max_uses: number; expires_at: string; revoked_at: string | null };

const roleNames: Record<string, string> = { admin: 'Administrador', editor: 'Editor', viewer: 'Solo ver', member: 'Miembro' };
const statusNames: Record<string, string> = { approved: 'Activo', pending: 'Pendiente', rejected: 'Rechazado', suspended: 'Desactivado' };
const inviteLink = (code: string, en = false) => { const url = new URL(en ? '/fellowship' : '/entre-hermanos', window.location.origin); url.searchParams.set('invite', code); return url.toString(); };
const inviteText = (name: string) => `${name ? 'Hola {name}.' : 'Hola.'} Te invito a Entre Hermanos, los servicios de nuestra iglesia. Toca este enlace y entras directo: {link}\nTu código es: {code}`;
const transferText = (name: string) => `${name ? 'Hola {name}.' : 'Hola.'} Este es tu nuevo enlace de Entre Hermanos para tu teléfono nuevo. Tócalo y entras con tu misma cuenta: {link}\nTu código es: {code}`;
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

function Avatar({ person, size = 56, detail }: { person: { name: string; photo_url: string | null }; size?: number; detail?: string }) {
  return <AvatarButton name={person.name} src={person.photo_url} size={size} detail={detail} />;
}

function EditPerson({ person, service, canEdit, isAdmin, isOwner, admins, close, saved, notify }: { person: Person; service?: Service; canEdit: boolean; isAdmin: boolean; isOwner: boolean; admins: number; close: () => void; saved: () => Promise<void>; notify: (m: string) => void }) {
  const { t } = useLanguage();
  const [name, setName] = useState(person.name);
  const [phone, setPhone] = useState(formatPhone(person.phone));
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
  // Si hay cambios sin guardar, se pregunta antes de cerrar.
  const snapshot = JSON.stringify([name, phone, photo, hasService, category, title, description, zone, photos, languages, published]);
  const [initial] = useState(snapshot);
  const confirm = useConfirm();
  const leave = async () => { if (canEdit && snapshot !== initial && !await confirm.ask({ title: t('Cambios sin guardar'), message: t('Tienes cambios sin guardar. ¿Salir sin guardar?'), confirm: t('Salir sin guardar'), cancel: t('Seguir editando'), danger: true })) return; close(); };
  const upload = async (original?: File) => {
    if (!original || !supabase) return;
    const file = await cropper.ask(original, true);
    if (!file) return;
    setBusy(true); setError('');
    try {
      const path = `${person.user_id}/${crypto.randomUUID()}.jpg`;
      const { error: up } = await supabase.storage.from('eh-photos').upload(path, await shrink(file), { contentType: 'image/jpeg' });
      if (up) throw new Error(`${t('No se pudo subir la foto.')} (${up.message})`);
      setPhoto(supabase.storage.from('eh-photos').getPublicUrl(path).data.publicUrl);
    } catch (e) { setError(e instanceof Error ? e.message : t('No se pudo subir la foto.')); }
    finally { setBusy(false); }
  };
  const removeService = async () => {
    if (!supabase || !await confirm.ask({ title: t('Eliminar servicio'), message: t('¿Eliminar el servicio de {name}? La persona sigue con acceso.', { name: person.name }), confirm: t('Eliminar servicio'), danger: true })) return;
    setBusy(true); setError('');
    const { error: err } = await supabase.rpc('eh_admin_delete_service', { p_church: churchId, p_user: person.user_id });
    setBusy(false);
    if (err) { setError(err.message || t('No se pudo eliminar.')); return; }
    await saved(); close();
  };
  const removePerson = async () => {
    if (!supabase || !await confirm.ask({ title: t('Eliminar persona'), message: admins > 1 && !isOwner ? t('¿Pedir eliminar a {name} por completo? Se necesita la aprobación de más de la mitad de los administradores. Si se aprueba, se borran su acceso, su perfil y su servicio.', { name: person.name }) : t('¿Eliminar a {name} por completo? Se borran su acceso, su perfil y su servicio. No se puede deshacer.', { name: person.name }), confirm: t('Eliminar persona'), danger: true })) return;
    setBusy(true); setError('');
    const { data: result, error: err } = await supabase.rpc('eh_request_action', { p_church: churchId, p_action: 'delete_member', p_user: person.user_id });
    setBusy(false);
    if (err) { setError(err.message || t('No se pudo eliminar.')); return; }
    await saved(); if (result === 'open') notify(t('Solicitud enviada. Falta la aprobación de los demás administradores.')); close();
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !canEdit) return;
    if (!validPhone(phone)) { setError(t('Revisa el teléfono. Para EE. UU. escribe los 10 dígitos.')); return; }
    setBusy(true); setError('');
    const svc = hasService ? { category, title, description, zone, offering: published, phoneIsWhatsApp: true, photos, languages } : null;
    const { error: err } = await supabase.rpc('eh_admin_update_member', { p_church: churchId, p_user: person.user_id, p_name: name, p_phone: phone.trim() ? normalizePhone(phone) : null, p_photo: photo || null, p_service: svc });
    setBusy(false);
    if (err) { setError(err.message || t('No se pudo guardar.')); return; }
    await saved(); close();
  };
  return <Modal title={canEdit ? t('Editar persona') : t('Ver persona')} close={() => void leave()}>
    {cropper.node}{confirm.node}
    <form onSubmit={save}>
      {error && <p className="form-error" role="alert">{t(error)}</p>}
      <div className="photo-row"><Avatar person={{ name, photo_url: photo || null }} size={96} detail={[formatPhone(phone), person.email].filter(Boolean).join(' · ') || undefined} />
        {canEdit && <div><label className="button secondary">{t('Cambiar foto')}<input type="file" accept="image/*" hidden onChange={e => void upload(e.target.files?.[0])} /></label>{photo && <button type="button" className="text-button" onClick={() => setPhoto('')}>{t('Quitar foto')}</button>}</div>}</div>
      <label className="field">{t('Nombre')}<input required maxLength={80} disabled={!canEdit} value={name} onChange={e => setName(e.target.value)} /></label>
      <label className="field">{t('Teléfono')}<input type="tel" inputMode="tel" maxLength={30} disabled={!canEdit} value={phone} onChange={e => setPhone(formatPhone(e.target.value))} placeholder="914-555-0123" /></label>
      {person.email && <p className="notice">{t('Correo de la cuenta:')}{' '}{person.email}</p>}
      <label className="check-label"><input type="checkbox" disabled={!canEdit} checked={hasService} onChange={e => setHasService(e.target.checked)} />{t('Tiene un servicio en el directorio')}</label>
      {hasService && <>
        <label className="field">{t('Oficio')}<select disabled={!canEdit} value={category} onChange={e => setCategory(e.target.value)}>{[...new Set([...categories, category])].map(c => <option key={c} value={c}>{t(c)}</option>)}</select></label>
        <label className="field">{t('Nombre del servicio')}<input minLength={5} maxLength={100} required disabled={!canEdit} value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label className="field">{t('Qué trabajos realiza')}<textarea rows={4} minLength={20} maxLength={600} required disabled={!canEdit} value={description} onChange={e => setDescription(e.target.value)} /></label>
        <div className="field">{t('Ciudad o zona (puedes poner varias)')}<ZonePicker placeholder={t('Escribe otra zona…')} addLabel={t('Agregar')} removeLabel={t('Quitar')} value={zone} onChange={setZone} disabled={!canEdit} /></div>
        <fieldset className="field lang-field"><legend>{t('Idiomas que habla')}</legend><div className="lang-options">{(['es', 'en'] as const).map(l => { const on = languages.includes(l); return <button type="button" key={l} role="checkbox" aria-checked={on} className={on ? 'on' : ''} disabled={!canEdit} onClick={() => setLanguages(on ? (languages.length > 1 ? languages.filter(x => x !== l) : languages) : [...languages, l])}>{l === 'es' ? 'Español' : 'English'}</button>; })}</div></fieldset>
        <div className="field">{t('Fotos del servicio')}<PhotoDropzone label={t('Arrastra tus fotos aquí')} hint={t('o toca para elegirlas')} remove={t('Quitar foto')} cover={t('Portada')} photos={photos} onChange={setPhotos} folder={person.user_id} disabled={!canEdit} /></div>
        <label className="check-label"><input type="checkbox" disabled={!canEdit} checked={published} onChange={e => setPublished(e.target.checked)} />{t('Mostrar en el directorio')}</label>
      </>}
      {canEdit && <div className="danger-zone">
        {service && <button type="button" className="button danger" disabled={busy} onClick={() => void removeService()}>{t('Eliminar servicio')}</button>}
        {isAdmin && !isOwnerEmail(person.email) && (person.role !== 'admin' || isOwner) && <button type="button" className="button danger" disabled={busy} onClick={() => void removePerson()}>{t('Eliminar persona')}</button>}
      </div>}
      <div className="modal-actions sticky"><button type="button" className="button secondary" onClick={() => void leave()}>{canEdit ? t('Cancelar') : t('Cerrar')}</button>{canEdit && <button className="button primary" disabled={busy}>{busy ? t('Guardando…') : t('Guardar')}</button>}</div>
    </form>
  </Modal>;
}

type Tab = 'posts' | 'messages' | 'people' | 'audit';
// El menú del panel: cada opción dice quién puede verla (el servidor lo vuelve a comprobar).
const tabs: { id: Tab; label: string; icon: typeof Mail; show: 'all' | 'edit' | 'admin' }[] = [
  { id: 'posts', label: 'Eventos y anuncios', icon: CalendarDays, show: 'all' },
  { id: 'messages', label: 'Mensajes', icon: Mail, show: 'all' },
  { id: 'people', label: 'Entre Hermanos', icon: KeyRound, show: 'all' },
  { id: 'audit', label: 'Auditoría', icon: History, show: 'admin' },
];

const tabHints: Record<Tab, string> = {
  people: 'Quién puede entrar a Entre Hermanos y con qué código.',
  posts: 'Avisos y eventos que ven los hermanos.',
  messages: 'Mensajes que la gente envía desde la página.',
  audit: 'Quién cambió qué, y cuándo.',
};

export default function AdminPage() {
  const { t, locale } = useLanguage();
  const remote = useRemoteDirectory();
  const myRole = remote.member?.status === 'approved' ? remote.member.role : 'member';
  const allowed = ['admin', 'editor', 'viewer'].includes(myRole);
  const canEdit = myRole === 'admin' || myRole === 'editor';
  const isAdmin = myRole === 'admin';
  // El administrador principal elimina a otros sin esperar votos; nadie puede eliminarlo a él.
  const iAmOwner = isAdmin && isOwnerEmail(remote.user?.email);
  const [people, setPeople] = useState<Person[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [query, setQuery] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fRole, setFRole] = useState('');
  const [fExtra, setFExtra] = useState<'' | 'nophoto' | 'noservice' | 'nophone'>('');
  const [sort, setSort] = useState<'name' | 'recent' | 'status'>('name');
  const [limit, setLimit] = useState(25);
  const [selected, setSelected] = useState<string[]>([]);
  const confirm = useConfirm();
  const [adding, setAdding] = useState<'' | 'person' | 'team'>('');
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [inviteLang, setInviteLang] = useState<'es' | 'en'>(locale === 'en' ? 'en' : 'es');
  // Enlace de cambio de teléfono: lleva la cuenta de siempre al teléfono nuevo.
  const [transfer, setTransfer] = useState<{ code: string; name: string; phone: string } | null>(null);
  const [created, setCreated] = useState<{ code: string; name: string; phone: string } | null>(null);
  const [staff, setStaff] = useState({ name: '', email: '', password: '', role: 'editor' });
  const [showPass, setShowPass] = useState(false);
  const [chosen, setTab] = useState<Tab | null>(null);
  const tab: Tab = chosen ?? 'posts';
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
    if (p.error || s.error || i.error) throw new Error(t('No pudimos cargar la lista. Inténtalo de nuevo.'));
    setPeople(p.data || []); setServices(s.data || []); setInvites(i.data || []);
    setLoaded(true);
  }, []);
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); setMessage(''); try { await action(); } catch (e) { setError(e instanceof Error ? e.message : t('No se pudo completar la acción.')); } finally { setBusy(false); } };
  useEffect(() => { if (allowed) void run(load); }, [allowed, load]);
  useLive(() => { if (allowed) return load(); }, []);
  const hasService = useCallback((id: string) => !!services.find(x => x.user_id === id)?.title, [services]);
  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    const rank: Record<string, number> = { pending: 0, approved: 1, suspended: 2, rejected: 3 };
    const list = people.filter(p => (!q || normalize(`${p.name} ${p.phone || ''} ${formatPhone(p.phone)} ${p.email || ''}`).includes(q))
      && (!fStatus || p.status === fStatus) && (!fRole || p.role === fRole)
      && (fExtra !== 'nophoto' || !p.photo_url) && (fExtra !== 'noservice' || !hasService(p.user_id)) && (fExtra !== 'nophone' || !p.phone));
    return [...list].sort((a, b) => sort === 'recent' ? b.requested_at.localeCompare(a.requested_at) : sort === 'status' ? (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || a.name.localeCompare(b.name) : a.name.localeCompare(b.name));
  }, [people, query, fStatus, fRole, fExtra, sort, hasService]);
  const shown = filtered.slice(0, limit);
  useEffect(() => { setLimit(25); }, [query, fStatus, fRole, fExtra, sort]);
  const filtersOn = !!(query || fStatus || fRole || fExtra);
  const counts = { active: people.filter(p => p.status === 'approved').length, pending: people.filter(p => p.status === 'pending').length, suspended: people.filter(p => p.status === 'suspended').length };
  const activeInvites = invites.filter(i => !i.revoked_at && i.uses < i.max_uses && new Date(i.expires_at).getTime() > Date.now());
  const adminIds = useMemo(() => people.filter(p => p.role === 'admin' && p.status === 'approved').map(p => p.user_id), [people]);
  const changeRole = (p: Person, role: string) => run(async () => {
    if (role === p.role) return;
    const toAdmin = role === 'admin', fromAdmin = p.role === 'admin';
    if (toAdmin || fromAdmin) {
      const many = adminIds.length > 1 && !iAmOwner;
      const ok = await confirm.ask({ title: t(toAdmin ? 'Hacer administrador' : 'Quitar administrador'), message: toAdmin
        ? t(many ? '¿Pedir que {name} sea administrador? Los administradores tienen todo el poder. Se necesita la aprobación de más de la mitad.' : '¿Hacer administrador a {name}? Tendrá todo el poder, incluso eliminar personas.', { name: p.name })
        : t(many ? '¿Pedir quitarle el rol de administrador a {name}? Se necesita la aprobación de más de la mitad.' : '¿Quitarle el rol de administrador a {name}?', { name: p.name }), confirm: t(many ? 'Enviar solicitud' : 'Confirmar'), danger: true });
      if (!ok) return;
      const { data, error: err } = await supabase!.rpc('eh_request_action', { p_church: churchId, p_action: toAdmin ? 'make_admin' : 'remove_admin', p_user: p.user_id, p_role: toAdmin ? null : role });
      if (err) throw new Error(err.message || t('No se pudo cambiar el rol.'));
      setMessage(data === 'done' ? t('Listo: el rol cambió.') : t('Solicitud enviada. Falta la aprobación de los demás administradores.'));
    } else {
      const { error: err } = await supabase!.rpc('eh_set_role', { p_church: churchId, p_user: p.user_id, p_role: role });
      if (err) throw new Error(err.message || t('No se pudo cambiar el rol.'));
    }
    await load(); await remote.reload();
  });
  const newLink = async (p: Person) => {
    if (p.email) {
      // Equipo (administradores, editores, solo ver): entra con correo y contraseña; se le manda el enlace para crear una nueva en el teléfono nuevo.
      if (!await confirm.ask({ title: t('Nuevo enlace'), message: t('¿Enviar a {email} un enlace para entrar desde su teléfono nuevo y crear su contraseña?', { email: p.email || '' }), confirm: t('Enviar enlace') })) return;
      void run(async () => {
        const { error: err } = await supabase!.auth.resetPasswordForEmail(p.email!, { redirectTo: `${window.location.origin}/admin` });
        if (err) throw new Error(t('No pudimos enviar el enlace. Inténtalo en unos minutos.'));
        setMessage(t('Enviamos el enlace a {email}. Debe abrirlo en el teléfono nuevo.', { email: p.email || '' }));
      });
      return;
    }
    if (!await confirm.ask({ title: t('Nuevo enlace'), message: t('¿Crear un enlace nuevo para {name}? Al usarlo en su teléfono nuevo, su cuenta pasa a ese teléfono y el teléfono de antes deja de entrar.', { name: p.name }), confirm: t('Crear enlace') })) return;
    void run(async () => {
      const { data, error: err } = await supabase!.rpc('eh_create_transfer_code', { p_church: churchId, p_user: p.user_id });
      if (err || !data?.[0]) throw new Error(err?.message || t('No se pudo crear el enlace.'));
      setTransfer({ code: data[0].code, name: p.name, phone: p.phone || '' }); setInviteLang(locale === 'en' ? 'en' : 'es');
    });
  };
  const rpc = (fn: string, args: Record<string, unknown>, fail: string) => run(async () => { const { error: err } = await supabase!.rpc(fn, args); if (err) throw new Error(err.message || fail); await load(); await remote.reload(); });

  const bulk = async (status: 'approved' | 'suspended') => {
    const ids = selected.filter(id => id !== remote.user?.id && people.find(p => p.user_id === id)?.role !== 'admin');
    if (!ids.length) return;
    if (!await confirm.ask(status === 'approved' ? { title: t('Activar personas'), message: t('¿Activar a {n} personas?', { n: ids.length }), confirm: t('Activar') } : { title: t('Desactivar personas'), message: t('¿Desactivar a {n} personas? No podrán entrar hasta que las actives.', { n: ids.length }), confirm: t('Desactivar'), danger: true })) return;
    void run(async () => {
      for (const id of ids) { const { error: err } = await supabase!.rpc('eh_review_membership', { p_church: churchId, p_user: id, p_status: status }); if (err) throw new Error(err.message || t('No se pudo completar la acción.')); }
      setSelected([]); await load(); await remote.reload(); setMessage(t('Listo: {n} personas actualizadas.', { n: ids.length }));
    });
  };
  const top = null;

  if (!supabase) return <>{top}<main className="directory-main"><p className="form-error">{t('Falta conectar Supabase (.env.local).')}</p></main></>;
  if (!remote.ready) return <div className="loading">{t('Cargando…')}</div>;
  if (!remote.user || remote.user.is_anonymous) return <>{top}<main className="directory-main gate-main"><section className="gate-panel"><h1>{t('Entrar al panel')}</h1><MembershipAccess user={null} refresh={remote.reload} /></section></main></>;
  if (!allowed) return <>{top}<main className="directory-main gate-main"><section className="gate-panel"><h1>{t('Sin permiso')}</h1><p>{t('Tu cuenta no tiene acceso al panel. Pide al administrador que te asigne un rol.')}</p><MembershipAccess user={remote.user} refresh={remote.reload} /><a className="button secondary" href="/">{t('Volver al directorio')}</a></section></main></>;

  return <>{top}
    <main className="directory-main admin-main">
      <nav className="admin-nav" aria-label={t('Secciones del panel')}>{tabs.filter(x => x.show === 'all' || (x.show === 'edit' ? canEdit : isAdmin)).map(({ id, label, icon: Icon }) =>
        <button type="button" key={id} aria-current={tab === id ? 'page' : undefined} onClick={e => { setTab(id); window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }}><Icon size={18} aria-hidden />{t(label)}</button>)}</nav>
      <Fold open={false} className="intro-fold" title={<><span className="fold-eyebrow">{t(roleNames[myRole])}</span>{people.find(p => p.user_id === remote.user?.id)?.name || remote.user?.email || t('Administrador')}</>}>
        <p>{t('Tu rol:')}{' '}<strong>{t(roleNames[myRole])}</strong>. {isAdmin ? t('Puedes hacerlo todo.') : canEdit ? t('Puedes publicar eventos y anuncios y dar accesos a Entre Hermanos.') : t('Solo puedes ver la información.')}</p>
        <div className="admin-actions">{remote.user?.email && <ChangePasswordButton email={remote.user.email} />}<a className="button secondary" href={locale === 'en' ? '/fellowship' : '/entre-hermanos'}>{t('Abrir {app}', { app: t('Entre Hermanos') })}</a><button className="button secondary" onClick={() => void supabase?.auth.signOut()}>{t('Salir')}</button></div>
      </Fold>
      <InstallApp banner />
      <p className="tab-hint">{t(tabHints[tab])}</p>
      {error && <p className="form-error" role="alert">{t(error)}</p>}{message && <p className="notice" role="status">{t(message)}</p>}
      {isAdmin && remote.user && <ApprovalsAdmin me={remote.user.id} admins={adminIds} changed={async () => { await load(); await remote.reload(); }} notify={setMessage} />}

      {tab === 'messages' && <MessagesAdmin canEdit={canEdit} />}
      {tab === 'audit' && isAdmin && <AuditAdmin />}
      {tab === 'posts' && <PostsAdmin canEdit={canEdit} />}
      {tab === 'people' && <>
      <ul className="admin-stats" aria-label={t('Resumen')}>
        <li><strong>{counts.active}</strong><span>{t('Activas')}</span></li>
        <li><strong>{counts.pending}</strong><span>{t('Pendientes')}</span></li>
        <li><strong>{counts.suspended}</strong><span>{t('Desactivadas')}</span></li>
        <li><strong>{activeInvites.length}</strong><span>{t('Códigos sin usar')}</span></li>
      </ul>
      {canEdit && <div className="admin-actions add-bar"><button type="button" className="button primary" aria-expanded={adding === 'person'} onClick={() => setAdding(adding === 'person' ? '' : 'person')}><UserPlus size={20} aria-hidden />{t('Agregar una persona')}</button>
        {isAdmin && <button type="button" className="button secondary" aria-expanded={adding === 'team'} onClick={() => setAdding(adding === 'team' ? '' : 'team')}><KeyRound size={20} aria-hidden />{t('Agregar al equipo')}</button>}</div>}
      <div className="admin-cols">
      {canEdit && adding === 'person' && <Modal title={t('Agregar una persona')} close={() => { setAdding(''); setCreated(null); }}>
        {error && <p className="form-error" role="alert">{t(error)}</p>}
        <p className="modal-intro">{t('Escribe su nombre y crea su código. Lo escribe una sola vez y entra. Sirve una vez y vence en 14 días.')}</p>
        <form onSubmit={e => { e.preventDefault(); if (!validPhone(newPhone)) { setError(t('Revisa el teléfono.')); return; } void run(async () => {
          const phone = newPhone.trim() ? normalizePhone(newPhone) : null;
          const { data, error: err } = await supabase!.rpc('eh_create_invite_code', { p_church: churchId, p_label: newName.trim(), p_phone: phone });
          if (err) throw new Error(err.message || t('No se pudo crear el código.'));
          setCreated({ code: data[0].code, name: newName.trim(), phone: newPhone }); setNewName(''); setNewPhone(''); await load();
        }); }}>
          <label className="field">{t('Nombre')}<input required maxLength={80} value={newName} onChange={e => setNewName(e.target.value)} /></label>
          <label className="field">{t('Teléfono (opcional)')}<input type="tel" inputMode="tel" maxLength={30} value={newPhone} onChange={e => setNewPhone(formatPhone(e.target.value))} /></label>
          <button className="button primary" disabled={busy}>{t('Crear código')}</button>
        </form>
        {created && <div className="invitation-result"><div className="seg" role="group" aria-label={t('Idioma del mensaje')}>{(['es', 'en'] as const).map(l => <button type="button" key={l} aria-pressed={inviteLang === l} onClick={() => setInviteLang(l)}>{l === 'es' ? 'Español · Entre Hermanos' : 'English · Fellowship'}</button>)}</div><p>{t('Código para')} {created.name || t('la persona')}{t('. Envíalo ahora: no se vuelve a mostrar.')}</p><code>{created.code}</code>
          {(() => { const msg = translate(inviteLang, inviteText(created.name), { name: created.name, link: inviteLink(created.code, inviteLang === 'en'), code: created.code }); return <>
            <p className="invite-preview" aria-label={t('Mensaje')}>{msg}</p>
            <a className="button primary" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${phoneDigits(created.phone)}?text=${encodeURIComponent(msg)}`}>{t('Enviar por WhatsApp')}</a>
            <button className="button secondary" onClick={() => void navigator.clipboard.writeText(msg).then(() => setMessage(t('Mensaje copiado.')))}>{t('Copiar mensaje')}</button></>; })()}
          <button className="button secondary" onClick={() => void navigator.clipboard.writeText(created.code).then(() => setMessage(t('Código copiado.')))}>{t('Copiar código')}</button>
          <button className="button secondary" onClick={() => void navigator.clipboard.writeText(inviteLink(created.code, inviteLang === 'en')).then(() => setMessage(t('Enlace copiado.')))}>{t('Copiar enlace')}</button></div>}
      </Modal>}

      {isAdmin && adding === 'team' && <Modal title={t('Agregar al equipo')} close={() => setAdding('')}>
        {error && <p className="form-error" role="alert">{t(error)}</p>}
        <p className="modal-intro">{t('Crea una cuenta con correo y contraseña para alguien que ayudará a administrar. Elige qué puede hacer.')}</p>
        <form onSubmit={e => { e.preventDefault(); void run(async () => {
          const { data, error: err } = await supabase!.functions.invoke('admin-create-user', { body: { church: churchId, ...staff, role: staff.role === 'admin' ? 'editor' : staff.role } });
          if (err || data?.error) { let msg = data?.error as string | undefined; try { msg = msg || (await (err as { context?: Response }).context?.json())?.error; } catch { /* sin detalle */ } throw new Error(msg || t('No se pudo crear la cuenta.')); }
          let note = t('Cuenta creada para {name}. Ya puede entrar en /admin con su correo y contraseña.', { name: staff.name });
          if (staff.role === 'admin') {
            // Se crea como editor y se pide el rol de administrador: así pasa por la aprobación de los demás.
            const { data: all } = await supabase!.rpc('eh_admin_people', { p_church: churchId });
            const made = (all as Person[] | null)?.find(x => x.email?.toLowerCase() === staff.email.trim().toLowerCase());
            if (!made) throw new Error(t('La cuenta se creó, pero no se pudo pedir el rol de administrador. Hazlo desde la lista de cuentas.'));
            const { data: result, error: askErr } = await supabase!.rpc('eh_request_action', { p_church: churchId, p_action: 'make_admin', p_user: made.user_id });
            if (askErr) throw new Error(askErr.message || t('No se pudo pedir el rol de administrador.'));
            note += ' ' + (result === 'done' ? t('Ya es administrador.') : t('El rol de administrador espera la aprobación de los demás administradores; mientras tanto es editor.'));
          }
          setMessage(note);
          setStaff({ name: '', email: '', password: '', role: staff.role }); setAdding(''); await load(); await remote.reload();
        }); }}>
          <label className="field">{t('Nombre')}<input required maxLength={80} value={staff.name} onChange={e => setStaff({ ...staff, name: e.target.value })} /></label>
          <label className="field">{t('Correo')}<input type="email" required maxLength={254} autoComplete="off" value={staff.email} onChange={e => setStaff({ ...staff, email: e.target.value })} /></label>
          <label className="field" htmlFor="staff-password">{t('Contraseña (mínimo 8 caracteres)')}</label>
          <div className="password-box"><input id="staff-password" type={showPass ? 'text' : 'password'} required minLength={8} maxLength={72} autoComplete="new-password" value={staff.password} onChange={e => setStaff({ ...staff, password: e.target.value })} /><button type="button" className="eye-button" aria-label={showPass ? t('Ocultar contraseña') : t('Ver contraseña')} aria-pressed={showPass} onClick={() => setShowPass(v => !v)}>{showPass ? <EyeOff size={24} /> : <Eye size={24} />}</button></div>
          <label className="field">{t('Qué puede hacer')}<select value={staff.role} onChange={e => setStaff({ ...staff, role: e.target.value })}>
            <option value="viewer">{t('Solo ver — mira las personas, no cambia nada')}</option>
            <option value="editor">{t('Editor — publica anuncios y da accesos a Entre Hermanos')}</option>
            <option value="admin">{t('Administrador — puede todo, incluso eliminar personas')}</option>
            </select></label>
          {staff.role === 'admin' && <p className="modal-intro">{adminIds.length > 1 ? t('Para dar poder de administrador se necesita que más de la mitad de los administradores estén de acuerdo. La cuenta empieza como editor.') : t('Eres el único administrador, así que la cuenta será administradora al instante.')}</p>}
          <button className="button primary" disabled={busy}>{t('Crear cuenta')}</button>
        </form></Modal>}
      </div>

      <Fold title={t('Cuentas ({n})', { n: people.length })}>
        <label className="field">{t('Buscar')}<input type="search" placeholder={t('Nombre, teléfono o correo')} value={query} onChange={e => setQuery(e.target.value)} /></label>
        <div className="filter-row">
          <label className="field">{t('Estado')}<select value={fStatus} onChange={e => setFStatus(e.target.value)}><option value="">{t('Todos')}</option>{Object.entries(statusNames).map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select></label>
          <label className="field">{t('Rol')}<select value={fRole} onChange={e => setFRole(e.target.value)}><option value="">{t('Todos')}</option>{Object.entries(roleNames).map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select></label>
          <label className="field">{t('Falta')}<select value={fExtra} onChange={e => setFExtra(e.target.value as typeof fExtra)}><option value="">{t('Nada en especial')}</option><option value="nophoto">{t('Sin foto')}</option><option value="nophone">{t('Sin teléfono')}</option><option value="noservice">{t('Sin servicio')}</option></select></label>
          <label className="field">{t('Ordenar')}<select value={sort} onChange={e => setSort(e.target.value as typeof sort)}><option value="name">{t('Nombre')}</option><option value="recent">{t('Más recientes')}</option><option value="status">{t('Estado')}</option></select></label>
        </div>
        <p className="list-meta" role="status">{t('Mostrando {a} de {b}', { a: shown.length, b: people.length })}{filtersOn && <button type="button" className="text-button" onClick={() => { setQuery(''); setFStatus(''); setFRole(''); setFExtra(''); }}>{t('Quitar filtros')}</button>}</p>
        {canEdit && <div className="bulk-bar"><label className="check-label"><input type="checkbox" checked={filtered.length > 0 && filtered.every(p => selected.includes(p.user_id))} onChange={e => setSelected(e.target.checked ? filtered.map(p => p.user_id) : [])} />{t('Elegir todas ({n})', { n: filtered.length })}</label>
          {selected.length > 0 && <><span>{t('{n} elegidas', { n: selected.length })}</span><button type="button" className="button secondary" disabled={busy} onClick={() => void bulk('approved')}>{t('Activar')}</button><button type="button" className="button secondary" disabled={busy} onClick={() => void bulk('suspended')}>{t('Desactivar')}</button></>}</div>}
        {!loaded && <div className="skeleton-list" aria-hidden="true"><i /><i /><i /></div>}
        <div className="people-list">{shown.map(p => {
          const mine = p.user_id === remote.user?.id;
          return <article className="person-row" key={p.user_id}>
            {canEdit && <input type="checkbox" className="row-check" aria-label={t('Elegir a {name}', { name: p.name })} checked={selected.includes(p.user_id)} onChange={e => setSelected(e.target.checked ? [...selected, p.user_id] : selected.filter(x => x !== p.user_id))} />}
            <Avatar person={p} detail={[formatPhone(p.phone), p.email].filter(Boolean).join(' · ') || undefined} />
            <div className="person-info"><strong>{p.name}{mine && ` ${t('(tú)')}`}</strong><span>{formatPhone(p.phone) || t('Sin teléfono')}{p.email ? ` · ${p.email}` : ''}</span>
              {services.find(s => s.user_id === p.user_id)?.title && <span>{t(services.find(s => s.user_id === p.user_id)!.category)}: {services.find(s => s.user_id === p.user_id)!.title}</span>}</div>
            <div className="person-tags"><span className={`tag ${p.status}`}>{t(statusNames[p.status] || p.status)}</span>
              {isAdmin && !mine && !isOwnerEmail(p.email) ? <select aria-label={t('Rol de {name}', { name: p.name })} value={p.role} disabled={busy} onChange={e => void changeRole(p, e.target.value)}>{Object.entries(roleNames).map(([v, l]) => <option key={v} value={v} disabled={v !== 'member' && v !== p.role && !p.email}>{t(l)}{v !== 'member' && !p.email ? ` ${t('(necesita cuenta con correo)')}` : ''}</option>)}</select> : <span className="tag">{isOwnerEmail(p.email) ? t('Administrador principal') : t(roleNames[p.role] || p.role)}</span>}</div>
            <div className="person-actions"><button className="button secondary" onClick={() => setEditing(p)}>{canEdit ? t('Editar') : t('Ver')}</button>
              {canEdit && !mine && p.status === 'approved' && (p.role === 'member' || !!p.email) && <button className="button secondary" disabled={busy} onClick={() => void newLink(p)}>{t('Nuevo enlace')}</button>}
              {canEdit && !mine && p.role !== 'admin' && (p.status === 'approved'
                ? <button className="button secondary" disabled={busy} onClick={async () => { if (await confirm.ask({ title: t('Desactivar'), message: t('¿Desactivar a {name}? No podrá entrar hasta que la actives.', { name: p.name }), confirm: t('Desactivar'), danger: true })) void rpc('eh_review_membership', { p_church: churchId, p_user: p.user_id, p_status: 'suspended' }, t('No se pudo desactivar.')); }}>{t('Desactivar')}</button>
                : <button className="button primary" disabled={busy} onClick={() => void rpc('eh_review_membership', { p_church: churchId, p_user: p.user_id, p_status: 'approved' }, t('No se pudo activar.'))}>{t('Activar')}</button>)}</div>
          </article>; })}
          {loaded && shown.length === 0 && <p>{t('No hay personas con esa búsqueda.')}</p>}</div>
        {filtered.length > shown.length && <button type="button" className="button secondary show-more" onClick={() => setLimit(limit + 25)}>{t('Ver más ({n})', { n: filtered.length - shown.length })}</button>}
      </Fold>

      <Fold title={t('Códigos sin usar ({n})', { n: activeInvites.length })}>
        {activeInvites.length === 0 && <p>{t('No hay códigos pendientes.')}</p>}
        {activeInvites.map(i => <div className="person-row" key={i.id}><div className="person-info"><strong>{i.label || t('Sin nombre')}</strong><span>{t('Vence el')}{' '}{new Date(i.expires_at).toLocaleDateString(locale)}{i.phone ? ` · ${formatPhone(i.phone)}` : ''}</span></div>
          {canEdit && <button className="button secondary" disabled={busy} onClick={async () => { if (await confirm.ask({ title: t('Anular código'), message: t('¿Anular el código de {name}?', { name: i.label || t('Sin nombre') }), confirm: t('Anular código'), danger: true })) void rpc('eh_revoke_invitation', { p_id: i.id }, t('No se pudo anular.')); }}>{t('Anular código')}</button>}</div>)}
      </Fold>
      </>}
    </main>
    {confirm.node}
    {transfer && <Modal title={t('Nuevo enlace')} close={() => setTransfer(null)}>
      <p className="modal-intro">{t('Envíaselo a {name}. Sirve una sola vez y vence en 14 días. Al usarlo en su teléfono nuevo, su cuenta (servicio, foto y guardados) pasa a ese teléfono.', { name: transfer.name })}</p>
      <div className="invitation-result"><div className="seg" role="group" aria-label={t('Idioma del mensaje')}>{(['es', 'en'] as const).map(l => <button type="button" key={l} aria-pressed={inviteLang === l} onClick={() => setInviteLang(l)}>{l === 'es' ? 'Español · Entre Hermanos' : 'English · Fellowship'}</button>)}</div><p>{t('Código para')} {transfer.name}{t('. Envíalo ahora: no se vuelve a mostrar.')}</p><code>{transfer.code}</code>
        {(() => { const msg = translate(inviteLang, transferText(transfer.name), { name: transfer.name, link: inviteLink(transfer.code, inviteLang === 'en'), code: transfer.code }); return <>
          <p className="invite-preview" aria-label={t('Mensaje')}>{msg}</p>
          <a className="button primary" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${phoneDigits(transfer.phone)}?text=${encodeURIComponent(msg)}`}>{t('Enviar por WhatsApp')}</a>
          <button className="button secondary" onClick={() => void navigator.clipboard.writeText(msg).then(() => setMessage(t('Mensaje copiado.')))}>{t('Copiar mensaje')}</button></>; })()}
        <button className="button secondary" onClick={() => void navigator.clipboard.writeText(inviteLink(transfer.code, inviteLang === 'en')).then(() => setMessage(t('Enlace copiado.')))}>{t('Copiar enlace')}</button></div>
    </Modal>}
    {editing && <EditPerson person={editing} service={services.find(s => s.user_id === editing.user_id)} isAdmin={isAdmin} isOwner={iAmOwner} admins={adminIds.length} notify={setMessage} canEdit={canEdit && (isAdmin || !['admin', 'editor'].includes(editing.role))} close={() => setEditing(null)} saved={async () => { await load(); await remote.reload(); setMessage(t('Cambios guardados.')); }} />}
  </>;
}
