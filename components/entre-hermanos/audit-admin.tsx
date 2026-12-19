'use client';

import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { Fold } from '@/components/entre-hermanos/fold';
import { useCallback, useEffect, useState } from 'react';
import { AvatarButton } from '@/components/entre-hermanos/avatar-button';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { DateRangeFilter, defaultRange, inRange, type Range } from '@/components/entre-hermanos/date-picker';

type Entry = { id: number; created_at: string; action: string; actor_name: string; actor_email: string | null; target_name: string | null; detail: string | null };

const labels: Record<string, string> = {
  person_created: 'agregó a un miembro', person_updated: 'editó a un miembro', person_deleted: 'eliminó a un miembro',
  service_created: 'publicó un servicio', service_updated: 'editó un servicio', service_deleted: 'eliminó un servicio',
  event_created: 'creó un evento', event_updated: 'editó un evento', event_deleted: 'eliminó un evento',
  announcement_created: 'creó un anuncio', announcement_updated: 'editó un anuncio', announcement_deleted: 'eliminó un anuncio',
  post_saved: 'guardó un evento o anuncio', post_deleted: 'eliminó un evento o anuncio',
  member_deleted: 'eliminó a una persona', admin_deleted_member: 'eliminó a una persona', admin_deleted_service: 'eliminó un servicio',
  admin_updated_member: 'editó a una persona', invitation_created: 'creó un código', invitation_revoked: 'anuló un código',
  code_redeemed: 'entró con un código', transfer_link_created: 'creó un enlace de cambio de teléfono para', device_transferred: 'pasó su cuenta a un teléfono nuevo,', membership_approved: 'activó el acceso de', membership_suspended: 'desactivó el acceso de',
  membership_rejected: 'rechazó el acceso de', membership_requested: 'pidió acceso',
  role_admin: 'hizo administrador a', approval_requested: 'pidió aprobación:', approval_approved: 'aprobó:', approval_rejected: 'rechazó:',
  role_viewer: 'cambió el rol a "Solo ver" de', role_editor: 'cambió el rol a "Editor" de', role_member: 'cambió el rol a "Miembro" de',
};
const kinds: Record<string, (a: string) => boolean> = {
  all: () => true,
  deleted: a => /deleted|revoked|rejected|suspended/.test(a),
  published: a => /created|saved/.test(a),
  edited: a => /updated/.test(a),
};

// Solo para el administrador: el servidor rechaza a cualquier otro rol.
export function AuditAdmin() {
  const { t, locale } = useLanguage();
  const [items, setItems] = useState<Entry[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [photos, setPhotos] = useState<Record<number, string>>({});
  const [range, setRange] = useState<Range>(defaultRange);
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const load = useCallback(async (before?: number) => {
    if (!supabase) return;
    setBusy(true); setError('');
    const { data, error: err } = await supabase.rpc('eh_admin_audit', { p_church: churchId, p_limit: 100, p_before: before ?? null });
    setBusy(false);
    if (err) { setError(err.message || t('No pudimos cargar la auditoría.')); return; }
    const rows = (data || []) as Entry[];
    setItems(prev => before ? [...prev, ...rows] : rows); setMore(rows.length === 100);
    if (rows.length) {
      const { data: pics } = await supabase.rpc('eh_admin_audit_photos', { p_church: churchId, p_ids: rows.map(r => r.id) });
      if (pics) setPhotos(prev => ({ ...prev, ...Object.fromEntries((pics as { id: number; actor_photo: string }[]).map(p => [p.id, p.actor_photo])) }));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const q = query.trim().toLowerCase();
  const shown = items.filter(e => inRange(e.created_at, range) && kinds[kind](e.action) && (!q || `${e.actor_name} ${e.actor_email || ''} ${e.target_name || ''} ${e.detail || ''}`.toLowerCase().includes(q)));
  return <Fold title={t('Auditoría')}>
    <p>{t('Quién publicó, editó o eliminó cada cosa. Solo tú puedes ver esto.')}</p>
    {error && <p className="form-error" role="alert">{t(error)}</p>}
    <DateRangeFilter value={range} onChange={setRange} />
    <div className="filter-row"><div className="seg" role="group" aria-label={t('Tipo')}>{[['all', t('Todo')], ['published', t('Publicado')], ['edited', t('Editado')], ['deleted', t('Eliminado')]].map(([v, l]) => <button type="button" key={v} aria-pressed={kind === v} onClick={() => setKind(v)}>{l}</button>)}</div>
      <label className="field">{t('Buscar')}<input type="search" placeholder={t('Persona o título')} value={query} onChange={e => setQuery(e.target.value)} /></label></div>
    <div className="people-list">{shown.map(e => <article className="person-row audit-row" key={e.id}>
      <AvatarButton name={e.actor_name} src={photos[e.id]} size={48} detail={e.actor_email || undefined} />
      <div className="person-info"><strong>{e.actor_name} {t(labels[e.action] || e.action)}{e.target_name && !/^(service|member)_/.test(e.action) ? ` ${e.target_name}` : ''}</strong>
        <span>{e.detail ? `“${e.detail}”` : ''}{e.target_name && /^(service|member)_/.test(e.action) ? `${e.detail ? ' · ' : ''}${t('de {name}', { name: e.target_name })}` : ''}</span>
        <span>{new Date(e.created_at).toLocaleString(locale)}{e.actor_email ? ` · ${e.actor_email}` : ''}</span></div>
    </article>)}
      {!busy && shown.length === 0 && <p>{t('No hay movimientos con esos filtros.')}</p>}</div>
    {more && <button className="button secondary" disabled={busy} onClick={() => void load(items[items.length - 1]?.id)}>{busy ? t('Cargando…') : t('Ver más antiguos')}</button>}
  </Fold>;
}
