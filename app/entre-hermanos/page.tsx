'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Share2, HelpCircle, ArrowLeft, MousePointerClick, Gift, HandHeart, Heart, Leaf, MapPin, MessageCircle, Phone, Search, Wrench, X, Check } from 'lucide-react';
import { LangChoice, TextFields } from '@/components/entre-hermanos/lang-choice';
import { modeOf, pack, pick, slots, type TextMode } from '@/lib/entre-hermanos/text-lang';
import { Disclaimer } from '@/components/entre-hermanos/disclaimer';
import { HelpGuide } from '@/components/entre-hermanos/help-guide';
import { CommunityBoard, PendingCheck } from '@/components/entre-hermanos/community-board';
import { isUuid, itemLink, shareLink } from '@/lib/entre-hermanos/share';
import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { CodeGate } from '@/components/entre-hermanos/membership-access';
import { Modal } from '@/components/entre-hermanos/modal';
import { useRemoteDirectory } from '@/lib/entre-hermanos/use-remote-directory';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { Lightbox } from '@/components/entre-hermanos/lightbox';
import { PhotoDropzone } from '@/components/entre-hermanos/photo-dropzone';
import { ZonePicker, splitZones } from '@/components/entre-hermanos/zone-picker';
import { languageNames, langsOf, type Lang, formatPhone } from '@/lib/entre-hermanos/directory';
import { categories, DEFAULT_PHONE, SESSION_KEY, serviceAreas, emptyStore, filterProfiles, initials, normalize, normalizePhone, orderProfiles, parseGateSession, parseStore, phoneDigits, STORAGE_KEY, validateContact, validateProfile, whatsappPhone, type GateSession, type Profile, type Store } from '@/lib/entre-hermanos/directory';

type View = 'hub' | 'services' | 'volunteers' | 'gifts';

function ContactActions({ profile }: { profile: Profile }) {
  const { t } = useLanguage();
  const [preview, setPreview] = useState<'phone' | 'whatsapp' | null>(null);
  const examplePhone = profile.demo || phoneDigits(profile.phone) === DEFAULT_PHONE;
  const exampleWhatsApp = profile.demo || whatsappPhone(profile) === DEFAULT_PHONE;
  const whatsapp = whatsappPhone(profile);
  return <><div className="contact-actions">
    {profile.phone && (examplePhone ? <button className="button primary" onClick={() => setPreview('phone')}><Phone size={20} />{t('Llamar')}</button> : <a className="button primary" href={`tel:+${phoneDigits(profile.phone)}`}><Phone size={20} />{t('Llamar')}</a>)}
    {whatsapp && (exampleWhatsApp ? <button className="button secondary" onClick={() => setPreview('whatsapp')}><MessageCircle size={20} />{t('Escribir por WhatsApp')}</button> : <a className="button secondary" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(t('Hola {name}, vi tu servicio en {app} y quisiera más información.\n{link}', { name: profile.name.split(' ')[0], app: t('Entre Hermanos'), link: itemLink('services', profile.id) }))}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={20} />{t('Escribir por WhatsApp')}</a>)}
    {examplePhone && <small className="example-contact">{t('Celular y WhatsApp de ejemplo')}: {formatPhone(DEFAULT_PHONE)}</small>}
    {!profile.phone && !whatsapp && <p>{t('Esta persona aún no ha añadido su contacto.')}</p>}
  </div>{preview && <Modal title={t('Contacto de ejemplo')} close={() => setPreview(null)}><div className="alert-content"><span className="alert-icon">{preview === 'phone' ? <Phone size={28} /> : <MessageCircle size={28} />}</span><h3>{formatPhone(DEFAULT_PHONE)}</h3><p>{t('Este número es de demostración. Con un contacto real, este botón abrirá la llamada o el chat de WhatsApp.')}</p><button className="button primary" onClick={() => setPreview(null)}>{t('Entendido')}</button></div></Modal>}</>;
}

function ProfileForm({ profile, allCategories, save, cancel, canDelete, onDelete }: {
  profile: Profile;
  allCategories: string[];
  save: (p: Profile) => boolean | Promise<boolean>;
  cancel: () => void;
  canDelete?: boolean;
  onDelete?: () => boolean | Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState(profile);
  const [mode, setMode] = useState<TextMode>(modeOf(profile));
  const [es, setEs] = useState(slots(profile).es);
  const [en, setEn] = useState(slots(profile).en);
  const merged = { ...draft, ...pack(mode, es, en) };
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [custom, setCustom] = useState(!allCategories.includes(profile.category));
  const [discard, setDiscard] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(merged) !== JSON.stringify({ ...profile, ...pack(modeOf(profile), slots(profile).es, slots(profile).en) });
  const close = () => { if (saving) return; if (dirty) setDiscard(true); else cancel(); };
  const update = (key: keyof Profile, value: string | boolean | string[]) => { setDraft(d => ({ ...d, [key]: value })); setErrors({}); };
  const go = (next: number) => { setStep(next); setErrors({}); requestAnimationFrame(() => heading.current?.focus()); };
  const error = (key: string) => errors[key] ? <span id={`${key}-error`} className="field-error">{t(errors[key])}</span> : null;
  const props = (key: string) => ({ 'aria-invalid': !!errors[key], 'aria-describedby': errors[key] ? `${key}-error` : undefined });
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const next = step === 1 ? { ...validateContact(draft, true), ...(!draft.name.trim() ? { name: 'Escribe tu nombre (máximo 80 caracteres).' } : {}) } : validateProfile(step === 2 ? { ...merged, offering: true } : merged);
    if (step >= 2 && mode === 'both') { if (merged.titleAlt.length < 5 || merged.titleAlt.length > 100) next.titleAlt = 'Agrega un título de 5 a 100 caracteres.'; if (merged.descriptionAlt.length < 20 || merged.descriptionAlt.length > 600) next.descriptionAlt = 'Describe tu servicio en 20 a 600 caracteres.'; }
    if (supabase && !/^\+[1-9]\d{7,14}$/.test(normalizePhone(draft.phone))) next.phone = 'Agrega un teléfono real para publicar.';
    if (supabase && draft.whatsappDifferent && !/^\+[1-9]\d{7,14}$/.test(normalizePhone(draft.whatsappNumber || ''))) next.whatsappNumber = 'Agrega un WhatsApp real para publicar.';
    setErrors(next);
    if (Object.keys(next).length) { requestAnimationFrame(() => errorRef.current?.focus()); return; }
    if (step < 3) go(step + 1);
    else {
      setSaving(true); setSaveError('');
      try { await save({ ...merged, name: draft.name.trim(), category: draft.category.trim(), zone: draft.zone.trim(), phone: normalizePhone(draft.phone), whatsappNumber: normalizePhone(draft.whatsappNumber || '') }); }
      catch { setSaveError('No se pudo guardar el servicio. Revisa tu conexión y tu acceso e inténtalo de nuevo.'); }
      finally { setSaving(false); }
    }
  };
  const remove = async () => {
    if (!onDelete || saving) return;
    setSaving(true); setSaveError('');
    try { await onDelete(); }
    catch { setSaveError('No se pudo eliminar el servicio. Inténtalo de nuevo.'); setConfirmDelete(false); }
    finally { setSaving(false); }
  };
  if (confirmDelete) return <Modal title={t('¿Eliminar mi servicio?')} close={() => !saving && setConfirmDelete(false)}><div className="alert-content"><span className="alert-icon"><X size={28} /></span><p>{t('Se borrará de este navegador y dejará de aparecer en el directorio. Esta acción no se puede deshacer.')}</p><div className="modal-actions"><button className="button secondary" disabled={saving} autoFocus onClick={() => setConfirmDelete(false)}>{t('Conservar servicio')}</button><button className="button danger" disabled={saving} onClick={() => void remove()}>{t(saving ? 'Eliminando…' : 'Sí, eliminar')}</button></div></div></Modal>;
  if (discard) return <Modal title={t('¿Salir sin guardar?')} close={() => setDiscard(false)}><div className="alert-content"><span className="alert-icon"><Leaf size={28} /></span><p>{t('Los cambios que hiciste todavía no están guardados.')}</p><div className="modal-actions"><button className="button primary" autoFocus onClick={() => setDiscard(false)}>{t('Seguir editando')}</button><button className="button secondary" onClick={cancel}>{t('Salir sin guardar')}</button></div></div></Modal>;
  return <Modal title={t(profile.name ? 'Editar mi servicio' : 'Ofrecer mis servicios')} close={close}>
    <form noValidate onSubmit={submit}>
      {saveError && <p className="form-error" role="alert">{t(saveError)}</p>}
      <p className="step-counter">{t('Paso {step} de 3', { step })}</p>
      <h3 tabIndex={-1} ref={heading}>{t(step === 1 ? 'Tu nombre y teléfono' : step === 2 ? 'Qué trabajo haces y dónde' : 'Revisar y publicar')}</h3>
      {Object.keys(errors).length > 0 && <div className="form-error" role="alert" tabIndex={-1} ref={errorRef}>{t('Revisa los campos señalados antes de continuar.')}{step === 3 && <button type="button" className="text-button" onClick={() => go(errors.phone || errors.name || errors.whatsappNumber ? 1 : 2)}>{t('Corregir mis datos')}</button>}</div>}
      {step === 1 && <>
        {supabase && <div className="field">{t('Tu foto (opcional)')}<PhotoDropzone max={1} photos={draft.photoUrl ? [draft.photoUrl] : []} folder={draft.userId} onChange={v => update('photoUrl', v[0] || '')} label={t('Toca para subir tu foto')} hint={t('o arrástrala aquí')} remove={t('Quitar foto')} cover="" /></div>}
        <label className="field">{t('Tu nombre')}<input autoComplete="name" maxLength={80} value={draft.name} onChange={e => update('name', e.target.value)} {...props('name')} />{error('name')}</label>
        <label className="field">{t('Teléfono de contacto')}<input type="tel" autoComplete="tel" inputMode="tel" placeholder={formatPhone(DEFAULT_PHONE)} maxLength={30} value={formatPhone(draft.phone)} onChange={e => update('phone', formatPhone(e.target.value))} {...props('phone')} /><small>{t('Para otro país, escribe + y el código de país. Ejemplo: +509…')}</small>{error('phone')}</label>
        <fieldset><legend>{t('¿Usas WhatsApp en este número?')}</legend><div className="radio-options">
          <label><input type="radio" name="whatsapp" checked={!!draft.phoneIsWhatsApp} onChange={() => setDraft(d => ({ ...d, phoneIsWhatsApp: true, whatsappDifferent: false }))} />{t('Sí')}</label>
          <label><input type="radio" name="whatsapp" checked={!draft.phoneIsWhatsApp} onChange={() => setDraft(d => ({ ...d, phoneIsWhatsApp: false }))} />{t('No')}</label>
        </div></fieldset>
        {!draft.phoneIsWhatsApp && <label className="check-label"><input type="checkbox" checked={!!draft.whatsappDifferent} onChange={e => update('whatsappDifferent', e.target.checked)} />{t('Uso WhatsApp con otro número')}</label>}
        {draft.whatsappDifferent && <label className="field">{t('Número de WhatsApp')}<input type="tel" inputMode="tel" maxLength={30} value={formatPhone(draft.whatsappNumber)} onChange={e => update('whatsappNumber', formatPhone(e.target.value))} {...props('whatsappNumber')} />{error('whatsappNumber')}</label>}
      </>}
      {step === 2 && <>
        <p className="required-note">{t('Solo lo necesario. Todos los campos de este paso son obligatorios.')}</p>
        <label className="field">{t('Oficio o especialidad')} *<select required value={custom ? '__custom' : draft.category} onChange={e => { setCustom(e.target.value === '__custom'); update('category', e.target.value === '__custom' ? '' : e.target.value); }} {...props('category')}>{allCategories.map(c => <option key={c} value={c}>{t(c)}</option>)}<option value="__custom">{t('+ Agregar mi oficio')}</option></select>{!custom && error('category')}</label>
        {custom && <label className="field">{t('¿Cuál es tu oficio?')} *<input required maxLength={50} value={draft.category} onChange={e => update('category', e.target.value)} {...props('category')} />{error('category')}</label>}
        <LangChoice mode={mode} onChange={m => { setMode(m); setErrors({}); }} />
        <TextFields mode={mode} es={es} en={en} setEs={v => { setEs(v); setErrors({}); }} setEn={v => { setEn(v); setErrors({}); }} errEs={mode === 'en' ? undefined : { title: errors.title, description: errors.description }} errEn={mode === 'es' ? undefined : mode === 'en' ? { title: errors.title, description: errors.description } : { title: errors.titleAlt, description: errors.descriptionAlt }} titleLabel={t('Nombre de tu servicio')} descLabel={t('¿Qué trabajos realizas?')} placeholder={t('Por ejemplo: reparación de baños y cocinas')} hint={t('Describe tu servicio en unas pocas frases.')} titleMax={100} descMax={600} />
        <fieldset className="field lang-field" {...props('languages')}><legend>{t('Idiomas que hablas')} *</legend><div className="lang-options">{(['es', 'en'] as Lang[]).map(l => { const on = langsOf(draft).includes(l); return <button type="button" key={l} role="checkbox" aria-checked={on} className={on ? 'on' : ''} onClick={() => { const cur = langsOf(draft); const next = on ? cur.filter(x => x !== l) : [...cur, l]; update('languages', next); }}>{languageNames[l]}</button>; })}</div><small>{t('Marca los dos si hablas español e inglés.')}</small>{error('languages')}</fieldset>
        <div className="field">{t('Ciudad o zona donde trabajas')} *<ZonePicker value={draft.zone} onChange={v => update('zone', v)} ariaProps={props('zone')} placeholder={t('Escribe otra zona…')} addLabel={t('Agregar')} removeLabel={t('Quitar')} /><small>{t('Puedes elegir varias zonas. NYC, New Jersey, Yonkers, Vermont y zonas cercanas.')}</small>{error('zone')}</div>
        {supabase && <div className="field">{t('Fotos de tu trabajo (opcional)')}<PhotoDropzone photos={draft.photos || []} folder={draft.userId} onChange={v => update('photos', v)} label={t('Arrastra tus fotos aquí')} hint={t('o toca para elegirlas')} remove={t('Quitar foto')} cover={t('Portada')} /></div>}
      </>}
      {step === 3 && <>
        <div className="review"><h4>{draft.name}</h4><p><strong>{t(draft.category)}</strong> · {draft.zone}</p><p>{merged.title}</p><p>{merged.description}</p>{mode === 'both' && <><p lang="en">{merged.titleAlt}</p><p lang="en">{merged.descriptionAlt}</p></>}<p>{t('Teléfono de contacto')}: {formatPhone(draft.phone)}</p><p>WhatsApp: {draft.phoneIsWhatsApp ? formatPhone(draft.phone) : draft.whatsappDifferent ? formatPhone(draft.whatsappNumber) : t('No')}</p><p>{t(draft.availability)}</p></div>
        <label className="check-label"><input type="checkbox" checked={draft.offering} onChange={e => update('offering', e.target.checked)} />{t('Mostrar mi servicio y teléfono en el directorio')}</label>
        <p className="notice">{t(supabase ? 'Al publicar, tu nombre, servicio y contacto serán visibles para quienes consulten el directorio. Puedes retirar tu servicio cuando quieras. La iglesia no se hace responsable de los trabajos que acuerdes con otros hermanos.' : 'Esta demostración guarda tu servicio solo en este navegador. No se comparte con otros dispositivos.')}</p>
        {canDelete && <button type="button" className="text-button danger-link" disabled={saving} onClick={() => setConfirmDelete(true)}>{t('Eliminar mi servicio')}</button>}
      </>}
      <div className="modal-actions"><button disabled={saving} type="button" className="button secondary" onClick={step > 1 ? () => go(step - 1) : close}>{t(step > 1 ? 'Volver' : 'Cancelar')}</button><button disabled={saving} className="button primary">{t(saving ? 'Guardando…' : step < 3 ? 'Continuar' : draft.offering ? 'Guardar y publicar' : 'Guardar sin publicar')}<Check size={18} /></button></div>
    </form>
  </Modal>;
}

export default function Home() {
  const { t, locale } = useLanguage();
  const [localStore, setStore] = useState<Store>(emptyStore);
  const [localReady, setReady] = useState(false);
  const [gate, setGate] = useState<GateSession | null>(null);
  const [gateName, setGateName] = useState('');
  const [gatePhone, setGatePhone] = useState('');
  const [gateCode, setGateCode] = useState('');
  const [gateError, setGateError] = useState('');
  const remote = useRemoteDirectory();
  const store = remote.active ? remote.store : localStore;
  const ready = remote.active ? remote.ready : localReady;
  const [warning, setWarning] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [zone, setZone] = useState('');
  const [language, setLanguage] = useState<Lang | ''>('');
  const [tab, setTab] = useState<'directory' | 'favorites'>('directory');
  const [editor, setEditor] = useState<Profile | null>(null);
  const [detail, setDetail] = useState<Profile | null>(null);
  const [lightbox, setLightbox] = useState<{ photos: string[]; start: number } | null>(null);
  const [help, setHelp] = useState(false);
  const [toast, setToast] = useState('');
  const [view, setView] = useState<View>('hub');
  const [tick, setTick] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const results = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    setGate(parseGateSession(localStorage.getItem(SESSION_KEY)));
    if (supabase) return;
    try {
      let loaded = parseStore(localStorage.getItem(STORAGE_KEY));
      if (!localStorage.getItem(STORAGE_KEY)) {
        const old = JSON.parse(localStorage.getItem('eh-profile') || 'null');
        if (old && typeof old.name === 'string' && old.name.trim()) {
          const p: Profile = { id: crypto.randomUUID(), name: old.name, category: old.category || 'Electricidad', title: 'Servicios para mi comunidad', description: old.description || '', zone: old.zone || '', phone: old.phone || DEFAULT_PHONE, offering: !!old.offering, availability: 'Consultar disponibilidad', phoneIsWhatsApp: true, whatsappDifferent: false, whatsappNumber: '' };
          loaded = { ...loaded, profiles: [p], sessionId: p.id };
        }
      }
      setStore(loaded);
    } catch { setWarning('No pudimos leer los datos guardados en este navegador.'); }
    setReady(true);
  }, []);
  // La dirección dice dónde estás (?v=servicios|voluntarios|regalos) y qué publicación abrir (?id=), para poder compartir enlaces.
  useEffect(() => {
    const read = () => {
      const q = new URLSearchParams(window.location.search);
      const v = q.get('v');
      setView(v === 'services' || v === 'volunteers' || v === 'gifts' ? v : 'hub');
      const id = q.get('id');
      setOpenId(isUuid(id) ? id : null);
    };
    read();
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []);
  const go = (next: View) => {
    const url = new URL(window.location.href);
    url.search = '';
    if (next !== 'hub') url.searchParams.set('v', next);
    window.history.pushState(null, '', url);
    setView(next); setOpenId(null); setDetail(null); window.scrollTo(0, 0);
  };
  const clearId = () => { setOpenId(null); const url = new URL(window.location.href); url.searchParams.delete('id'); window.history.replaceState(null, '', url); };
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 8000); return () => clearTimeout(timer); }, [toast]);
  const commit = (next: Store) => {
    setStore(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); setWarning(''); return true; }
    catch { setWarning('No se pudieron guardar los cambios en este navegador. Se conservarán solo durante esta sesión.'); return false; }
  };
  const leaveGate = () => {
    localStorage.removeItem(SESSION_KEY);
    setGate(null);
    setGateName('');
    setGatePhone('');
    setGateCode('');
    setToast('Sesión cerrada. Tus datos siguen guardados en este navegador.');
  };
  const user = store.profiles.find(p => p.id === store.sessionId);
  const favoriteKey = user?.id || 'visitor';
  const favoriteIds = store.favorites[favoriteKey] || [];
  const people = useMemo(() => store.profiles.filter(p => p.offering), [store.profiles]);
  const allCategories = [...new Set([...categories, ...store.profiles.map(p => p.category).filter(Boolean)])].sort((a, b) => t(a).localeCompare(t(b), locale));
  // Filtros "inteligentes": cada lista solo muestra lo que tiene resultados según lo que ya elegiste en los otros.
  const scope = people.filter(p => tab !== 'favorites' || favoriteIds.includes(p.id));
  const tally = <T,>(items: T[]) => { const m = new Map<T, number>(); items.forEach(i => m.set(i, (m.get(i) || 0) + 1)); return m; };
  const catCounts = tally(filterProfiles(scope, query, '', zone, t, language).map(p => p.category));
  const zoneCounts = tally(filterProfiles(scope, query, category, '', t, language).flatMap(p => [...new Set(splitZones(p.zone))]));
  const langCounts = tally(filterProfiles(scope, query, category, zone, t, '').flatMap(p => langsOf(p)));
  const categoryOptions = [...new Set([...catCounts.keys(), ...(category ? [category] : [])])].sort((a, b) => t(a).localeCompare(t(b), locale));
  const zones = [...new Set([...zoneCounts.keys(), ...(zone ? [zone] : [])])].sort();
  const list = orderProfiles(filterProfiles(people, query, category, zone, t, language).filter(p => tab !== 'favorites' || favoriteIds.includes(p.id)), 'category', 0, locale, t);
  const reset = () => { setQuery(''); setCategory(''); setZone(''); setLanguage(''); };
  const favorite = async (id: string) => {
    const added = !favoriteIds.includes(id);
    if (remote.active) {
      if (remote.member?.status !== 'approved') { return; }
      try { await remote.favorite(id,added); setToast(added ? 'Servicio guardado. Lo encontrarás en Mis guardados.' : 'Servicio eliminado de tus guardados.'); }
      catch { setToast('No se pudo guardar el cambio. Inténtalo de nuevo.'); }
      return;
    }
    const saved = commit({ ...store, favorites: { ...store.favorites, [favoriteKey]: added ? [...favoriteIds, id] : favoriteIds.filter(v => v !== id) } });
    setToast(saved ? added ? 'Servicio guardado. Lo encontrarás en Mis guardados.' : 'Servicio eliminado de tus guardados.' : 'Cambio aplicado solo durante esta sesión.');
  };
  const openEditor = (p?: Profile) => {
    if (remote.active && remote.member?.status !== 'approved') { return; }
    setEditor(p || (user && !user.title ? { ...user, offering: true, languages: user.languages || ['es'] } : user) || {
      id: crypto.randomUUID(),
      name: gate?.name || '',
      phone: gate?.phone || DEFAULT_PHONE,
      category: 'Electricidad',
      title: '',
      description: '',
      zone: '',
      languages: ['es'],
      offering: true,
      availability: 'Consultar disponibilidad',
      phoneIsWhatsApp: true,
      whatsappDifferent: false,
      whatsappNumber: '',
    });
  };
  const save = async (profile: Profile) => {
    const target = remote.active ? otherUser(profile.id) : null;
    if (target && supabase) {
      const { error } = await supabase.rpc('eh_admin_update_member', { p_church: churchId, p_user: target, p_name: profile.name, p_phone: normalizePhone(profile.phone), p_photo: profile.photoUrl || null, p_service: { category: profile.category, title: profile.title, description: profile.description, zone: profile.zone, offering: profile.offering, phoneIsWhatsApp: profile.phoneIsWhatsApp ?? true, whatsappNumber: profile.whatsappDifferent ? profile.whatsappNumber : '', availability: profile.availability, photos: profile.photos || [] } });
      if (error) throw new Error(error.message);
      await remote.reload(); setEditor(null); setToast('Los cambios se guardaron.'); return true;
    }
    if (remote.active) { await remote.save(profile); setEditor(null); setToast(profile.offering ? 'Tu servicio está publicado.' : 'Tu servicio se guardó sin publicar.'); return true; }
    const canon = allCategories.find(c => normalize(c) === normalize(profile.category));
    const p = { ...profile, category: canon || profile.category };
    const favorites = { ...store.favorites, [p.id]: [...new Set([...(store.favorites[p.id] || []), ...(store.favorites.visitor || [])])] };
    delete favorites.visitor;
    const saved = commit({ ...store, profiles: [...store.profiles.filter(v => v.id !== p.id), p], sessionId: p.id, favorites });
    setEditor(null);
    setToast(saved ? p.offering ? 'Tu servicio se guardó en este navegador.' : 'Tu perfil se guardó sin publicar el servicio.' : 'Cambio aplicado solo durante esta sesión.');
    return saved;
  };
  const removeService = async (id: string) => {
    const target = remote.active ? otherUser(id) : null;
    if (target && supabase) {
      const { error } = await supabase.rpc('eh_admin_delete_service', { p_church: churchId, p_user: target });
      if (error) throw new Error(error.message);
      await remote.reload(); setEditor(null); setToast('El servicio se eliminó del directorio.'); return true;
    }
    if (remote.active) {
      const own = store.profiles.find(p => p.id === id);
      if (!own) throw new Error('No se pudo eliminar el servicio.');
      await remote.save({ ...own, offering: false, title: '', description: '', zone: '', category: own.category || 'Electricidad' });
      setEditor(null);
      setToast('Tu servicio se eliminó del directorio.');
      return true;
    }
    const favorites: Record<string, string[]> = {};
    for (const [key, ids] of Object.entries(store.favorites)) {
      if (key === id) continue;
      favorites[key] = ids.filter(v => v !== id);
    }
    const remaining = store.profiles.filter(v => v.id !== id);
    const saved = commit({
      ...store,
      profiles: remaining,
      sessionId: store.sessionId === id ? (remaining[0]?.id || null) : store.sessionId,
      favorites,
    });
    setEditor(null);
    setToast(saved ? 'Tu servicio se eliminó de este navegador.' : 'Cambio aplicado solo durante esta sesión.');
    return saved;
  };
  useEffect(() => {
    if (view !== 'services' || !openId || !ready || remote.member?.status !== 'approved') return;
    const found = store.profiles.find(p => p.id === openId && p.offering);
    if (found) setDetail(found); else setToast('Esta publicación ya no está disponible.');
    clearId();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, openId, ready, remote.member?.status, store.profiles]);
  const text = (p: Profile) => p.demo ? { title: t(p.title), description: t(p.description), foreign: false, written: locale } : pick(p, locale);
  const doShare = async (p: Profile) => { const r = await shareLink('services', p.id, text(p).title); if (r === 'copied') setToast('Enlace copiado.'); else if (r === 'failed') setToast('No se pudo compartir. Inténtalo de nuevo.'); };
  const isAdmin = remote.active && remote.member?.status === 'approved' && remote.member.role === 'admin';
  const canManage = (id: string) => {
    if (!store.profiles.some(p => p.id === id)) return false;
    if (remote.active) return id === store.sessionId || isAdmin;
    return true;
  };
  const otherUser = (id: string) => { const p = store.profiles.find(v => v.id === id); return isAdmin && p?.userId && p.userId !== remote.user?.id ? p.userId : null; };
  if (!ready) return <div className="loading">{t('Preparando tu comunidad…')}</div>;
  if (remote.active && remote.member?.status !== 'approved') {
    return <>
      <main id="main" className="directory-main gate-main">
        <section className="gate-panel">
          <h1>{t('Bienvenido a Entre Hermanos')}</h1>
          <p>{t('Aquí encuentras los oficios y talentos de tu iglesia. Para entrar, escribe el código que te dieron.')}</p>
          <CodeGate member={remote.member} refresh={remote.reload} />
          <p className="gate-help">{t('¿No tienes código? Pídelo en la oficina.')}</p>
        </section>
      </main>
    </>;
  }
  if (!remote.active) {
    return <main id="main" className="directory-main gate-main"><section className="gate-panel"><span className="eyebrow">{t('Iglesia Alianza Oasis')}</span><h1>{t('Entre Hermanos no está disponible por ahora.')}</h1><p>{t('Inténtalo de nuevo más tarde.')}</p></section></main>;
  }
  return <>
    <main id="main" className="directory-main">
      {(warning || remote.error) && <div className="form-error" role="alert">{t(warning || remote.error)}{remote.active && <button className="text-button" onClick={() => void remote.reload()}>{t("Reintentar")}</button>}</div>}
      <PendingCheck userId={remote.user?.id} changed={() => setTick(n => n + 1)} notify={setToast} />
      {view === 'hub' ? <section className="hub" aria-labelledby="hub-title">
        <span className="eyebrow">{gate ? `${t('Hola,')} ${gate.name}` : t('Iglesia Alianza Oasis')}</span>
        <h1 id="hub-title">{t('¿Qué quieres hacer hoy?')}</h1>
        <p>{t('Toca una opción para empezar.')}</p>
        <div className="hub-grid">
          <button type="button" className="hub-card hub-services" onClick={() => go('services')}><span className="hub-icon" aria-hidden="true"><Wrench size={44} /></span><span className="hub-text"><strong>{t('Contratar')}</strong><small>{t('Contrata a un hermano de la iglesia')}</small><small>{t('Patrocina a los nuestros')}</small><span className="hub-tap" aria-hidden="true"><MousePointerClick size={20} />{t('Toca aquí')}</span></span></button>
          <button type="button" className="hub-card hub-volunteers" onClick={() => go('volunteers')}><span className="hub-icon" aria-hidden="true"><HandHeart size={44} /></span><span className="hub-text"><strong>{t('Voluntarios')}</strong><small>{t('Ayudar o pedir ayuda.')}</small><span className="hub-tap" aria-hidden="true"><MousePointerClick size={20} />{t('Toca aquí')}</span></span></button>
          <button type="button" className="hub-card hub-gifts" onClick={() => go('gifts')}><span className="hub-icon" aria-hidden="true"><Gift size={44} /></span><span className="hub-text"><strong>{t('Donar')}</strong><small>{t('Dar algo a un hermano.')}</small><span className="hub-tap" aria-hidden="true"><MousePointerClick size={20} />{t('Toca aquí')}</span></span></button>
        </div>
      </section> : <nav className="section-nav" aria-label={t('Navegación principal')}>
        <button type="button" className="button secondary" onClick={() => go('hub')}><ArrowLeft size={20} />{t('Volver al inicio')}</button>
        {([['services', 'Contratar', Wrench], ['volunteers', 'Voluntarios', HandHeart], ['gifts', 'Donar', Gift]] as const).map(([id, label, Icon]) => <button type="button" key={id} aria-current={view === id ? 'page' : undefined} className={view === id ? 'active' : ''} onClick={() => go(id)}><Icon size={20} aria-hidden="true" />{t(label)}</button>)}
      </nav>}
      {view === 'services' && <>
      <section className="intro">
        <span className="eyebrow">{gate ? `${t('Hola,')} ${gate.name}` : t('Iglesia Alianza Oasis')}</span>
        <h1>{t('Encuentra a alguien que pueda ayudarte')}</h1>
        <p>{t('Busca un servicio y contacta directamente con la persona.')}</p>
        <button className="button primary big" onClick={() => openEditor()}>{t(user?.title ? 'Editar mi servicio' : 'Ofrecer mi servicio')}</button>

      </section>
      <nav aria-label={t('Navegación principal')} className="directory-tabs"><button aria-pressed={tab === 'directory'} className={tab === 'directory' ? 'active' : ''} onClick={() => { setTab('directory'); reset(); }}>{t('Todos los servicios')}</button><button aria-pressed={tab === 'favorites'} className={tab === 'favorites' ? 'active' : ''} onClick={() => { setTab('favorites'); reset(); }}>{t('Mis guardados')} ({favoriteIds.length})</button></nav>
      <section id="search" aria-label={t('Buscar servicios')}>
        <form className="search-form" onSubmit={e => { e.preventDefault(); results.current?.focus(); results.current?.scrollIntoView({ block: 'start', behavior: 'instant' }); }}>
          <label className="field">{t('¿Qué servicio necesitas?')}<input type="search" placeholder={t('Por ejemplo: plomería, limpieza o costura')} value={query} onChange={e => setQuery(e.target.value)} /></label>
          <label className="field">{t('Tipo de servicio')}<select value={category} onChange={e => setCategory(e.target.value)}><option value="">{t('Todos los oficios')}</option>{categoryOptions.map(c => <option key={c} value={c}>{t(c)} ({catCounts.get(c) || 0})</option>)}</select></label>
          <label className="field">{t('Ciudad o zona')}<select value={zone} onChange={e => setZone(e.target.value)}><option value="">{t('Todas las zonas')}</option>{zones.map(z => <option key={z} value={z}>{z} ({zoneCounts.get(z) || 0})</option>)}</select></label>
          <label className="field">{t('Idioma que necesitas')}<select value={language} onChange={e => setLanguage(e.target.value as Lang | '')}><option value="">{t('Cualquier idioma')}</option>{(['es', 'en'] as Lang[]).filter(l => langCounts.has(l) || language === l).map(l => <option key={l} value={l}>{languageNames[l]} ({langCounts.get(l) || 0})</option>)}</select></label>
          <button className="button primary"><Search size={20} />{t('Buscar')}</button>
        </form>
        <Disclaimer topic="services" className="in-services" />
        <div className="results-bar"><h2 tabIndex={-1} ref={results}>{t(tab === 'favorites' ? 'Mis servicios guardados' : 'Servicios disponibles')}</h2><p role="status">{list.length} {t(list.length === 1 ? 'servicio encontrado' : 'servicios encontrados')}</p>{(query || category || zone || language) && <button className="button secondary" onClick={reset}>{t('Ver todos')}</button>}</div>
        {list.length > 0 ? <div className="service-grid">{list.map(p => <article className="service-card" key={p.id}>
          {!!p.photos?.length && <button type="button" className="card-cover" aria-label={`${t('Ver foto')}: ${p.name}`} onClick={() => setLightbox({ photos: p.photos!, start: 0 })}><img src={p.photos[0]} alt="" loading="lazy" />{p.photos.length > 1 && <span>+{p.photos.length - 1}</span>}</button>}
          <div className="card-top"><span className="service-category">{t(p.category)}</span>{p.demo && <span className="example-badge">{t('Ejemplo')}</span>}{canManage(p.id) && <span className="example-badge">{t('Tu servicio')}</span>}{text(p).foreign && <span className="example-badge">{t(p.lang === 'en' ? 'Escrito en inglés' : 'Escrito en español')}</span>}</div>
          <div className="person"><span className="avatar" aria-hidden="true">{p.photoUrl ? <img src={p.photoUrl} alt="" /> : initials(p.name)}</span><h3>{p.name}</h3></div>
          <p className="location"><MapPin size={18} aria-hidden="true" />{p.zone}</p>
          <p className="langs"><span>{t('Habla')}:</span> {langsOf(p).map(l => languageNames[l]).join(' · ')}</p>
          <h4>{text(p).title}</h4><p className="card-description">{text(p).description}</p>
          <ContactActions profile={p} />
          <div className="card-footer">
            <button className="text-button" onClick={() => setDetail(p)}>{t('Ver más información')}</button>
            <button className="text-button" onClick={() => void doShare(p)}><Share2 size={18} />{t('Compartir')}</button>
            {canManage(p.id) ? (
              <button className="text-button" onClick={() => openEditor(p)}>{t('Editar o eliminar')}</button>
            ) : (
              <button className="text-button" aria-pressed={favoriteIds.includes(p.id)} aria-label={`${t(favoriteIds.includes(p.id) ? 'Quitar de guardados' : 'Guardar servicio')}: ${p.name}`} onClick={() => favorite(p.id)}><Heart size={18} fill={favoriteIds.includes(p.id) ? 'currentColor' : 'none'} />{t(favoriteIds.includes(p.id) ? 'Guardado' : 'Guardar')}</button>
            )}
          </div>
        </article>)}</div> : <div className="empty-state"><h3>{t(tab === 'favorites' && !query && !category && !zone ? 'Todavía no tienes servicios guardados' : 'No encontramos servicios con esta búsqueda')}</h3><p>{t(tab === 'favorites' && !query && !category && !zone ? 'Pulsa Guardar en un servicio para encontrarlo aquí después.' : 'Prueba con otro servicio o consulta todas las zonas.')}</p><button className="button primary" onClick={() => { reset(); setTab('directory'); }}>{t('Ver todos los servicios')}</button></div>}
      </section></>}
      {(view === 'volunteers' || view === 'gifts') && <CommunityBoard key={`${view}-${tick}`} group={view} me={user} userId={remote.user?.id} canModerate={remote.member?.role === 'admin' || remote.member?.role === 'editor'} openId={openId} opened={clearId} notify={setToast} />}
      <section className="help-strip"><div><h2>{t('¿Necesitas ayuda para usar la web?')}</h2><p>{t('Te lo explicamos paso a paso, con dibujos.')}</p></div><button className="button primary big" onClick={() => setHelp(true)}><HelpCircle size={24} />{t('Ver cómo se usa')}</button></section>
    </main>
    <footer className="eh-footer"><div className="footer-actions">
                    {remote.active ? <button className="button secondary" onClick={() => void supabase?.auth.signOut()}>{t('Salir')}</button> : <button className="button secondary" onClick={leaveGate}>{t('Salir')}</button>}
        </div><p className="footer-note">{t('Entre Hermanos es una ayuda entre hermanos. La iglesia no se hace responsable de los acuerdos, trabajos, ayudas ni donaciones.')}</p></footer>
    {editor && <ProfileForm profile={editor} allCategories={allCategories} save={save} cancel={() => setEditor(null)} canDelete={canManage(editor.id)} onDelete={() => removeService(editor.id)} />}
    {detail && <Modal title={t('Información del servicio')} close={() => setDetail(null)}><span className="service-category">{t(detail.category)}</span><div className="person detail-person">{detail.photoUrl ? <button type="button" className="avatar avatar-btn" aria-label={t('Ver foto')} onClick={() => setLightbox({ photos: [detail.photoUrl!], start: 0 })}><img src={detail.photoUrl} alt="" /></button> : <span className="avatar" aria-hidden="true">{initials(detail.name)}</span>}<h3>{detail.name}</h3></div>{!!detail.photos?.length && <div className="detail-photos">{detail.photos.map((u, n) => <button type="button" key={u} aria-label={`${t('Ver foto')} ${n + 1}`} onClick={() => setLightbox({ photos: detail.photos!, start: n })}><img src={u} alt="" loading="lazy" /></button>)}</div>}<h4>{text(detail).title}</h4>{text(detail).foreign && <p><span className="example-badge">{t(detail.lang === 'en' ? 'Escrito en inglés' : 'Escrito en español')}</span></p>}<p className="detail-text">{text(detail).description}</p><p className="location"><MapPin size={18} />{detail.zone}</p><p className="langs"><span>{t('Habla')}:</span> {langsOf(detail).map(l => languageNames[l]).join(' · ')}</p><p>{t(detail.availability)}</p><ContactActions profile={detail} /><button type="button" className="button secondary share-btn" onClick={() => void doShare(detail)}><Share2 size={18} />{t('Compartir')}</button><p className="notice">{t('Acuerda el alcance del trabajo, precio y disponibilidad directamente con quien ofrece el servicio.')} {t('La iglesia no se hace responsable de los trabajos entre hermanos.')}</p></Modal>}
    {help && <HelpGuide start={view === 'volunteers' || view === 'gifts' ? view : 'services'} close={() => setHelp(false)} />}
    {lightbox && <Lightbox photos={lightbox.photos} start={lightbox.start} close={() => setLightbox(null)} />}
    {toast && <div className="toast" role="status"><Check size={20} /><span>{t(toast)}</span><button aria-label={t('Cerrar aviso')} onClick={() => setToast('')}><X size={22} /></button></div>}
  </>;
}
