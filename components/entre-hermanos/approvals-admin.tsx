'use client';

import { useCallback, useState } from 'react';
import { Check, ShieldCheck, X } from 'lucide-react';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { useLive } from '@/lib/use-live';
import { Fold } from '@/components/entre-hermanos/fold';

export type Approval = {
  id: string; action: 'delete_member' | 'delete_record' | 'make_admin' | 'remove_admin'; target_name: string; new_role: string | null;
  requested_by: string; requested_by_name: string; approvals: string[]; rejections: string[]; expires_at: string;
};

export const approvalText: Record<Approval['action'], string> = {
  delete_member: 'eliminar a {name}', delete_record: 'eliminar la ficha de {name}',
  make_admin: 'hacer administrador a {name}', remove_admin: 'quitarle el rol de administrador a {name}',
};

/** Solicitudes que esperan el voto de los administradores. Se aprueban con más de la mitad. */
export function ApprovalsAdmin({ me, admins, changed, notify }: { me: string; admins: string[]; changed: () => Promise<void>; notify: (m: string) => void }) {
  const { t, locale } = useLanguage();
  const [items, setItems] = useState<Approval[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.from('eh_approvals').select('id,action,target_name,new_role,requested_by,requested_by_name,approvals,rejections,expires_at')
      .eq('church_id', churchId).eq('status', 'open').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(50);
    setItems((data || []) as Approval[]);
  }, []);
  useLive(load, ['eh_approvals'], 20000);
  const need = Math.floor(admins.length / 2) + 1;
  const vote = async (a: Approval, approve: boolean) => {
    if (!supabase) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('eh_vote_approval', { p_id: a.id, p_approve: approve });
    setBusy(false);
    if (error) { notify(error.message || t('No se pudo guardar tu voto.')); return; }
    await load(); await changed();
    notify(data === 'done' ? t('Aprobado y hecho.') : data === 'rejected' ? t('La solicitud fue rechazada.') : t('Tu voto quedó guardado.'));
  };
  const cancel = async (a: Approval) => {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.rpc('eh_cancel_approval', { p_id: a.id });
    setBusy(false);
    if (error) { notify(error.message || t('No se pudo cancelar.')); return; }
    await load(); notify(t('Solicitud cancelada.'));
  };
  if (!items.length) return null;
  return <Fold open className="approvals-fold" title={<><ShieldCheck size={18} aria-hidden /> {t('Aprobaciones pendientes ({n})', { n: items.length })}</>}>
    <p>{t('Estas acciones se hacen cuando más de la mitad de los administradores están de acuerdo. Se necesitan {n} de {total}.', { n: need, total: admins.length })}</p>
    <div className="approval-list">{items.map(a => {
      const yes = a.approvals.filter(x => admins.includes(x)).length;
      const mine = a.approvals.includes(me) ? 'yes' : a.rejections.includes(me) ? 'no' : '';
      const role = a.new_role ? ` (${t(a.new_role === 'editor' ? 'Editor' : a.new_role === 'viewer' ? 'Solo ver' : 'Miembro')})` : '';
      return <article className="approval-row" key={a.id}>
        <div className="approval-info"><strong>{a.requested_by_name} {t('pide')} {t(approvalText[a.action], { name: a.target_name })}{role}</strong>
          <span>{t('{a} de {b} aprobaciones', { a: yes, b: need })} · {t('Vence el')} {new Date(a.expires_at).toLocaleDateString(locale)}</span>
          <progress max={need} value={Math.min(yes, need)} aria-label={t('{a} de {b} aprobaciones', { a: yes, b: need })} /></div>
        <div className="person-actions">
          {mine !== 'yes' && <button type="button" className="button primary" disabled={busy} onClick={() => void vote(a, true)}><Check size={18} aria-hidden />{t('Aprobar')}</button>}
          {mine !== 'no' && <button type="button" className="button secondary" disabled={busy} onClick={() => void vote(a, false)}><X size={18} aria-hidden />{t('Rechazar')}</button>}
          {a.requested_by === me && <button type="button" className="text-button" disabled={busy} onClick={() => void cancel(a)}>{t('Cancelar solicitud')}</button>}
        </div>
        {mine && <small>{mine === 'yes' ? t('Ya aprobaste esto.') : t('Ya rechazaste esto.')}</small>}
      </article>;
    })}</div>
  </Fold>;
}
