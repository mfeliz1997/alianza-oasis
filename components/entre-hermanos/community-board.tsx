'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, EyeOff, Eye, Gift, HandHeart, HeartHandshake, MapPin, MessageCircle, Pencil, Share2, Trash2 } from 'lucide-react';
import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { Modal } from '@/components/entre-hermanos/modal';
import { useConfirm } from '@/components/entre-hermanos/confirm';
import { AvatarButton } from '@/components/entre-hermanos/avatar-button';
import { Disclaimer } from '@/components/entre-hermanos/disclaimer';
import { Lightbox } from '@/components/entre-hermanos/lightbox';
import { PhotoDropzone } from '@/components/entre-hermanos/photo-dropzone';
import { ZonePicker } from '@/components/entre-hermanos/zone-picker';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { DEFAULT_PHONE, formatPhone, normalizePhone, type Profile } from '@/lib/entre-hermanos/directory';
import { LangChoice, TextFields } from '@/components/entre-hermanos/lang-choice';
import { modeOf, pack, pick, slots, type TextMode } from '@/lib/entre-hermanos/text-lang';
import { fromShare, isUuid, itemLink, saveShare, shareLink, shareWhatsapp, validateShare, type Share, type ShareKind, type ShareRow } from '@/lib/entre-hermanos/share';

export type BoardGroup = 'volunteers' | 'gifts';

const emptyDraft = (kind: ShareKind, me?: Profile): Share => ({
  id: '', kind, userId: me?.userId || '', name: me?.name || '', title: '', description: '', zone: '',
  phone: me?.phone && me.phone !== DEFAULT_PHONE ? me.phone : '', phoneIsWhatsApp: true, whatsappNumber: '', photos: [], status: 'open', hidden: false, createdAt: '', lang: 'es', titleAlt: '', descriptionAlt: '',
});

function ShareForm({ draft, close, saved }: { draft: Share; close: () => void; saved: (share: Share) => Promise<void> }) {
  const { t } = useLanguage();
  const [d, setD] = useState(draft);
  const [mode, setMode] = useState<TextMode>(modeOf(draft));
  const [es, setEs] = useState(slots(draft).es);
  const [en, setEn] = useState(slots(draft).en);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState('');
  const kind = d.kind;
  const set = <K extends keyof Share>(k: K, v: Share[K]) => { setD(x => ({ ...x, [k]: v })); setErrors({}); };
  const err = (k: string) => errors[k] ? <span className="field-error">{t(errors[k])}</span> : null;
  const heading = kind === 'gift' ? 'Tengo algo para donar' : kind === 'help_offer' ? 'Quiero ayudar' : 'Necesito ayuda';
  const question = kind === 'gift' ? '¿Qué quieres donar?' : kind === 'help_offer' ? '¿Qué ayuda quieres dar?' : '¿Qué ayuda necesitas?';
  const example = kind === 'gift' ? 'Por ejemplo: un coche de bebé' : kind === 'help_offer' ? 'Por ejemplo: llevar a alguien al culto' : 'Por ejemplo: necesito ayuda con una mudanza';
  const more = kind === 'gift' ? 'Escribe qué es y en qué estado está.' : 'Cuándo puedes, dónde y cómo.';
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const packed = pack(mode, es, en);
    const found = validateShare({ ...d, title: packed.title, description: packed.description });
    if (mode === 'both') {
      if (packed.titleAlt.length < 4 || packed.titleAlt.length > 100) found.titleAlt = 'Escribe de 4 a 100 letras.';
      if (packed.descriptionAlt.length < 10 || packed.descriptionAlt.length > 500) found.descriptionAlt = 'Cuéntanos un poco más (de 10 a 500 letras).';
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true); setFail('');
    try { await saved({ ...d, ...packed, name: d.name.trim(), zone: d.zone.trim(), phone: normalizePhone(d.phone), whatsappNumber: d.phoneIsWhatsApp ? '' : normalizePhone(d.whatsappNumber) }); }
    catch (x) { setFail(x instanceof Error && x.message && !/fetch|network/i.test(x.message) ? x.message : 'No se pudo publicar. Revisa tu conexión e inténtalo de nuevo.'); }
    finally { setBusy(false); }
  };
  return <Modal title={t(heading)} close={() => !busy && close()}>
    <form noValidate onSubmit={submit}>
      {fail && <p className="form-error" role="alert">{t(fail)}</p>}
      <LangChoice mode={mode} onChange={m => { setMode(m); setErrors({}); }} />
      <TextFields mode={mode} es={es} en={en} setEs={v => { setEs(v); setErrors({}); }} setEn={v => { setEn(v); setErrors({}); }} errEs={mode === 'en' ? undefined : { title: errors.title, description: errors.description }} errEn={mode === 'es' ? undefined : mode === 'en' ? { title: errors.title, description: errors.description } : { title: errors.titleAlt, description: errors.descriptionAlt }} titleLabel={t(question)} descLabel={t('Cuéntanos más')} placeholder={t(example)} hint={t(more)} titleMax={100} descMax={500} />
      {supabase && <div className="field">{t(kind === 'gift' ? 'Fotos (opcional)' : 'Foto (opcional)')}<PhotoDropzone max={kind === 'gift' ? 3 : 1} photos={d.photos} folder={d.userId || undefined} onChange={v => set('photos', v)} label={t('Toca para subir una foto')} hint={t('o arrástrala aquí')} remove={t('Quitar foto')} cover="" /></div>}
      <div className="field">{t('Dónde')} *<ZonePicker value={d.zone} onChange={v => set('zone', v)} ariaProps={{ 'aria-invalid': !!errors.zone }} placeholder={t('Escribe otra zona…')} addLabel={t('Agregar')} removeLabel={t('Quitar')} />{err('zone')}</div>
      <label className="field">{t('Tu nombre')} *<input autoComplete="name" maxLength={80} value={d.name} onChange={e => set('name', e.target.value)} aria-invalid={!!errors.name} />{err('name')}</label>
      <label className="field">{t('Tu teléfono')} *<input type="tel" autoComplete="tel" inputMode="tel" maxLength={30} placeholder={formatPhone('+12125550123')} value={formatPhone(d.phone)} onChange={e => set('phone', formatPhone(e.target.value))} aria-invalid={!!errors.phone} />{err('phone')}</label>
      <label className="check-label"><input type="checkbox" checked={d.phoneIsWhatsApp} onChange={e => set('phoneIsWhatsApp', e.target.checked)} />{t('Uso WhatsApp en este número')}</label>
      {!d.phoneIsWhatsApp && <label className="field">{t('Número de WhatsApp')}<input type="tel" inputMode="tel" maxLength={30} value={formatPhone(d.whatsappNumber)} onChange={e => set('whatsappNumber', formatPhone(e.target.value))} aria-invalid={!!errors.whatsappNumber} />{err('whatsappNumber')}</label>}
      <p className="notice">{t('Solo la ven los hermanos de la iglesia. Quien te escriba verá tu nombre y tu teléfono.')} {t('La iglesia no se hace responsable de lo que acuerdes con otros hermanos.')}</p>
      <div className="modal-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>{t('Cancelar')}</button><button className="button primary" disabled={busy}>{t(busy ? 'Guardando…' : d.id ? 'Guardar cambios' : 'Publicar ahora')}<Check size={18} /></button></div>
    </form>
  </Modal>;
}

const LIFETIME = 30 * 24 * 3600 * 1000;
const alive = (s: Share) => Date.now() - Date.parse(s.createdAt) < LIFETIME;
const isNew = (s: Share) => Date.now() - Date.parse(s.createdAt) < 3 * 24 * 3600 * 1000;
const kindIcon = { gift: Gift, help_offer: HandHeart, help_need: HeartHandshake } as const;
const kindLabel = { gift: 'Donación', help_offer: 'Ofrecen ayuda', help_need: 'Piden ayuda' } as const;

export function CommunityBoard({ group, me, userId, canModerate, openId, opened, notify, helpButton }: {
  group: BoardGroup; me?: Profile; userId?: string; canModerate: boolean; openId: string | null; opened: () => void; notify: (m: string) => void; helpButton?: React.ReactNode;
}) {
  const { t, locale } = useLanguage();
  const { ask, node: confirmNode } = useConfirm();
  const [rows, setRows] = useState<Share[] | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState<Share | null>(null);
  const [detail, setDetail] = useState<Share | null>(null);
  const [filter, setFilter] = useState<'all' | 'help_offer' | 'help_need'>('all');
  const [photo, setPhoto] = useState<{ photos: string[]; start: number } | null>(null);
  const kinds: ShareKind[] = group === 'gifts' ? ['gift'] : ['help_offer', 'help_need'];

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: e } = await supabase.from('eh_shares').select('*').eq('church_id', churchId).order('created_at', { ascending: false }).limit(300);
    if (e) { setError('No pudimos cargar el directorio. Inténtalo de nuevo.'); return; }
    setError(''); setRows((data as ShareRow[]).map(fromShare));
  }, []);
  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [load]);

  // Un enlace compartido abre directo la publicación.
  useEffect(() => {
    if (!openId || !rows) return;
    const found = isUuid(openId) ? rows.find(r => r.id === openId && kinds.includes(r.kind)) : undefined;
    if (found) setDetail(found); else notify('Esta publicación ya no está disponible.');
    opened();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, rows]);

  const visible = useMemo(() => (rows || []).filter(r => alive(r) && kinds.includes(r.kind) && (group === 'gifts' || filter === 'all' || r.kind === filter) && (r.userId === userId || canModerate ? true : r.status === 'open' && !r.hidden)).sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, group, filter, userId, canModerate]);

  const save = async (s: Share) => {
    if (!supabase) return;
    await saveShare(s);
    setForm(null); setDetail(null); await load();
    notify(s.id ? 'Tus cambios se guardaron.' : 'Tu publicación ya está visible para los hermanos.');
  };
  const done = async (s: Share) => { try { await save({ ...s, status: 'done' }); notify('Marcada como lista. Gracias.'); } catch { notify('No se pudo guardar el cambio. Inténtalo de nuevo.'); } };
  const remove = async (s: Share) => {
    if (!supabase || !(await ask({ title: t('¿Eliminar esta publicación?'), message: t('Dejará de verse y no se puede deshacer.'), confirm: t('Sí, eliminar'), cancel: t('Conservar'), danger: true }))) return;
    const { error: e } = await supabase.rpc('eh_delete_share', { p_id: s.id });
    if (e) { notify('No se pudo eliminar. Inténtalo de nuevo.'); return; }
    setDetail(null); await load(); notify('Se eliminó la publicación.');
  };
  const hide = async (s: Share) => {
    if (!supabase) return;
    const { error: e } = await supabase.rpc('eh_hide_share', { p_id: s.id, p_hidden: !s.hidden });
    if (e) { notify('No se pudo guardar el cambio. Inténtalo de nuevo.'); return; }
    setDetail(null); await load(); notify(s.hidden ? 'La publicación vuelve a verse.' : 'La publicación quedó oculta.');
  };
  const share = async (s: Share) => { const r = await shareLink(group, s.id, pick(s, locale).title); if (r === 'copied') notify('Enlace copiado.'); else if (r === 'failed') notify('No se pudo compartir. Inténtalo de nuevo.'); };
  const whatsappHref = (s: Share) => {
    const number = shareWhatsapp(s);
    if (!number || number === DEFAULT_PHONE) return '';
    const text = s.kind === 'gift' ? 'Hola {name}, vi en {app} que donas: «{title}». Lo quiero, por favor.\n{link}' : s.kind === 'help_offer' ? 'Hola {name}, vi en {app} que quieres ayudar: «{title}». Me gustaría que me ayudes.\n{link}' : 'Hola {name}, vi en {app} que necesitas ayuda: «{title}». Quiero ayudarte.\n{link}';
    return `https://wa.me/${number}?text=${encodeURIComponent(t(text, { name: s.name.split(' ')[0], app: t('Entre Hermanos'), title: pick(s, locale).title, link: itemLink(group, s.id) }))}`;
  };
  const cta = (s: Share) => s.kind === 'gift' ? 'Lo quiero' : s.kind === 'help_offer' ? 'Quiero que me ayude' : 'Quiero ayudar a esta persona';

  const card = (s: Share) => {
    const Icon = kindIcon[s.kind];
    const mine = s.userId === userId;
    const href = whatsappHref(s);
    return <article key={s.id} className={`service-card share-card${s.status === 'done' ? ' is-done' : ''}${s.hidden ? ' is-hidden' : ''}`}>
      {!!s.photos.length && <button type="button" className="card-cover" aria-label={`${t('Ver foto')}: ${pick(s, locale).title}`} onClick={() => setPhoto({ photos: s.photos, start: 0 })}><img src={s.photos[0]} alt="" loading="lazy" />{s.photos.length > 1 && <span>+{s.photos.length - 1}</span>}</button>}
      <div className="card-top"><span className={`service-category kind-${s.kind}`}><Icon size={18} aria-hidden="true" /> {t(kindLabel[s.kind])}</span>{isNew(s) && s.status === 'open' && <span className="new-badge">{t('Nuevo')}</span>}{mine && <span className="example-badge">{t('Tuya')}</span>}{s.status === 'done' && <span className="example-badge">{t('Lista')}</span>}{s.hidden && <span className="example-badge">{t('Oculta')}</span>}{pick(s, locale).foreign && <span className="example-badge">{t(s.lang === 'en' ? 'Escrito en inglés' : 'Escrito en español')}</span>}</div>
      <h3 className="share-title">{pick(s, locale).title}</h3>
      <p className="card-description">{pick(s, locale).description}</p>
      <p className="location"><MapPin size={18} aria-hidden="true" />{s.zone}</p>
      <div className="person"><AvatarButton name={s.name} /><h4>{s.name}</h4></div>
      {s.status === 'open' && !mine && href && <div className="contact-actions"><a className="button wa" href={href} target="_blank" rel="noopener noreferrer"><MessageCircle size={22} />{t(cta(s))}</a></div>}
      <div className="card-footer">
        <button className="text-button" onClick={() => setDetail(s)}>{t('Ver más')}</button>
        <button className="text-button" onClick={() => void share(s)}><Share2 size={18} />{t('Compartir')}</button>
        {mine && s.status === 'open' && <button className="text-button" onClick={() => void done(s)}><Check size={18} />{t(s.kind === 'gift' ? 'Ya se donó' : s.kind === 'help_need' ? 'Ya recibí ayuda' : 'Marcar como lista')}</button>}
      </div>
    </article>;
  };

  const headline = group === 'gifts' ? 'Donar' : 'Voluntarios';
  return <section className="board" aria-labelledby="board-title">
    {confirmNode}
    <div className="board-head">
      <h2 id="board-title" tabIndex={-1}>{t(headline)}</h2>
      <div className="board-actions">
        {group === 'gifts'
          ? <button className="button primary big" onClick={() => setForm(emptyDraft('gift', me))}><Gift size={26} />{t('Tengo algo para donar')}</button>
          : <><button className="button primary big" onClick={() => setForm(emptyDraft('help_offer', me))}><HandHeart size={26} />{t('Quiero ayudar')}</button><button className="button secondary big" onClick={() => setForm(emptyDraft('help_need', me))}><HeartHandshake size={26} />{t('Necesito ayuda')}</button></>}
      </div>
    </div>
    <Disclaimer topic={group === 'gifts' ? 'gifts' : 'volunteers'} />
    {group === 'volunteers' && <div className="chip-row" role="group" aria-label={t('Voluntarios')}>{(['all', 'help_offer', 'help_need'] as const).map(k => <button key={k} type="button" aria-pressed={filter === k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{t(k === 'all' ? 'Todos' : kindLabel[k])}</button>)}</div>}
    {error && <div className="form-error" role="alert">{t(error)} <button className="text-button" onClick={() => void load()}>{t('Reintentar')}</button></div>}
    {rows === null && !error ? <p className="loading" role="status">{t('Preparando tu comunidad…')}</p>
      : visible.length ? <div className="service-grid">{visible.map(card)}</div>
      : <div className="empty-state"><h3>{t('Todavía no hay publicaciones aquí.')}</h3><p>{t('Sé la primera persona en publicar.')}</p></div>}
    {helpButton}
    {form && <ShareForm draft={form} close={() => setForm(null)} saved={save} />}
    {detail && <Modal title={pick(detail, locale).title} close={() => setDetail(null)}>
      <span className={`service-category kind-${detail.kind}`}>{t(kindLabel[detail.kind])}</span>
      {!!detail.photos.length && <div className="detail-photos">{detail.photos.map((u, n) => <button type="button" key={u} aria-label={`${t('Ver foto')} ${n + 1}`} onClick={() => setPhoto({ photos: detail.photos, start: n })}><img src={u} alt="" loading="lazy" /></button>)}</div>}
      <p className="detail-text">{pick(detail, locale).description}</p>
      <p className="location"><MapPin size={18} />{detail.zone}</p>
      <div className="person detail-person"><AvatarButton name={detail.name} /><h3>{detail.name}</h3></div>
      {detail.status === 'open' && detail.userId !== userId && whatsappHref(detail) && <div className="contact-actions"><a className="button wa" href={whatsappHref(detail)} target="_blank" rel="noopener noreferrer"><MessageCircle size={22} />{t(cta(detail))}</a></div>}
      <div className="modal-actions wrap">
        <button className="button secondary" onClick={() => void share(detail)}><Share2 size={18} />{t('Compartir')}</button>
        {detail.userId === userId && <button className="button secondary" onClick={() => { setForm(detail); setDetail(null); }}><Pencil size={18} />{t('Editar')}</button>}
        {(detail.userId === userId || canModerate) && <button className="button danger" onClick={() => void remove(detail)}><Trash2 size={18} />{t('Eliminar')}</button>}
        {canModerate && detail.userId !== userId && <button className="button secondary" onClick={() => void hide(detail)}>{detail.hidden ? <Eye size={18} /> : <EyeOff size={18} />}{t(detail.hidden ? 'Mostrar' : 'Ocultar')}</button>}
      </div>
    </Modal>}
    {photo && <Lightbox photos={photo.photos} start={photo.start} close={() => setPhoto(null)} />}
  </section>;
}

const DAY = 24 * 3600 * 1000;
const snoozeKey = (id: string) => `eh-ask-${id}`;
const question: Record<ShareKind, { ask: string; yes: string; no: string; closes: boolean }> = {
  gift: { ask: '¿Ya donaste «{title}»?', yes: 'Sí, ya se donó', no: 'Todavía no', closes: true },
  help_need: { ask: '¿Ya recibiste ayuda con «{title}»?', yes: 'Sí, ya recibí ayuda', no: 'Todavía no', closes: true },
  help_offer: { ask: '¿Todavía puedes ayudar con «{title}»?', yes: 'Sí, sigo disponible', no: 'Ya no', closes: false },
};

/** Al entrar, la persona que publicó ve si su publicación sigue abierta y la cierra con un toque. */
export function PendingCheck({ userId, changed, notify }: { userId?: string; changed: () => void; notify: (m: string) => void }) {
  const { t, locale } = useLanguage();
  const [mine, setMine] = useState<Share[]>([]);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    if (!supabase || !userId) return;
    void supabase.from('eh_shares').select('*').eq('church_id', churchId).eq('user_id', userId).eq('status', 'open').then(({ data }) => setMine(((data || []) as ShareRow[]).map(fromShare)));
  }, [userId]);
  const next = mine.filter(s => alive(s) && !hidden.includes(s.id) && Date.now() - Date.parse(s.createdAt) > DAY && Date.now() - Number(localStorage.getItem(snoozeKey(s.id)) || 0) > 3 * DAY)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0];
  if (!next) return null;
  const q = question[next.kind];
  const later = () => { localStorage.setItem(snoozeKey(next.id), String(Date.now())); setHidden(h => [...h, next.id]); };
  const yes = async () => {
    if (busy) return;
    if (!q.closes) { later(); return; }
    setBusy(true);
    try { await saveShare({ ...next, status: 'done' }); setHidden(h => [...h, next.id]); notify('Marcada como lista. Gracias.'); changed(); }
    catch { notify('No se pudo guardar el cambio. Inténtalo de nuevo.'); }
    finally { setBusy(false); }
  };
  const no = async () => {
    if (busy) return;
    if (q.closes) { later(); return; }
    setBusy(true);
    try { await saveShare({ ...next, status: 'done' }); setHidden(h => [...h, next.id]); notify('Marcada como lista. Gracias.'); changed(); }
    catch { notify('No se pudo guardar el cambio. Inténtalo de nuevo.'); }
    finally { setBusy(false); }
  };
  return <section className="pending-check" role="region" aria-label={t('Tu publicación')}>
    <span className="pending-icon" aria-hidden="true">{next.kind === 'gift' ? <Gift size={26} /> : <HandHeart size={26} />}</span>
    <div className="pending-body">
      <p className="pending-q">{t(q.ask, { title: pick(next, locale).title })}</p>
      <div className="pending-actions">
        <button type="button" className="button primary" disabled={busy} onClick={() => void yes()}><Check size={20} />{t(q.yes)}</button>
        <button type="button" className="button secondary" disabled={busy} onClick={() => void no()}>{t(q.no)}</button>
      </div>
    </div>
  </section>;
}
