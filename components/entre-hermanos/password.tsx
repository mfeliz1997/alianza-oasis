'use client';

import { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { supabase } from '@/lib/entre-hermanos/supabase';
import { Modal } from '@/components/entre-hermanos/modal';
import { useLanguage } from '@/components/entre-hermanos/language-provider';

// Se lee al cargar el módulo: Supabase borra el # de la dirección al abrir el enlace del correo.
const openedFromEmail = typeof window !== 'undefined' && /type=recovery/.test(window.location.hash);

function PasswordField({ id, label, value, onChange, autoComplete }: { id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const { t } = useLanguage();
  const [show, setShow] = useState(false);
  return <>
    <label className="field" htmlFor={id}>{label}</label>
    <div className="password-box"><input id={id} type={show ? 'text' : 'password'} required minLength={autoComplete === 'new-password' ? 8 : 1} maxLength={72} autoComplete={autoComplete} value={value} onChange={e => onChange(e.target.value)} />
      <button type="button" className="eye-button" aria-label={t(show ? 'Ocultar contraseña' : 'Ver contraseña')} aria-pressed={show} onClick={() => setShow(v => !v)}>{show ? <EyeOff size={24} /> : <Eye size={24} />}</button></div>
  </>;
}

/** Cambiar la contraseña con la sesión abierta. Pide la actual para confirmar que eres tú. */
export function ChangePassword({ email, close }: { email: string; close: () => void }) {
  const { t } = useLanguage();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || busy) return;
    if (next.length < 8) { setError(t('La contraseña nueva necesita al menos 8 caracteres.')); return; }
    if (next !== again) { setError(t('Las contraseñas nuevas no son iguales.')); return; }
    if (next === current) { setError(t('Elige una contraseña distinta a la actual.')); return; }
    setBusy(true); setError('');
    const check = await supabase.auth.signInWithPassword({ email, password: current });
    if (check.error) { setBusy(false); setError(t('La contraseña actual no es correcta.')); return; }
    const { error: err } = await supabase.auth.updateUser({ password: next });
    setBusy(false);
    if (err) { setError(t('No se pudo cambiar la contraseña. Inténtalo de nuevo.')); return; }
    setDone(true);
  };
  return <Modal title={t('Cambiar contraseña')} close={close}>
    {done ? <>
      <p className="notice" role="status">{t('Listo. Tu contraseña se cambió.')}</p>
      <div className="modal-actions"><button type="button" className="button primary" onClick={close}>{t('Cerrar')}</button></div>
    </> : <form onSubmit={e => void submit(e)}>
      <p className="modal-intro">{t('Escribe tu contraseña actual y luego la nueva (mínimo 8 caracteres).')}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <PasswordField id="pw-current" label={t('Contraseña actual')} value={current} onChange={setCurrent} autoComplete="current-password" />
      <PasswordField id="pw-new" label={t('Contraseña nueva')} value={next} onChange={setNext} autoComplete="new-password" />
      <PasswordField id="pw-again" label={t('Repite la contraseña nueva')} value={again} onChange={setAgain} autoComplete="new-password" />
      <button className="button primary" disabled={busy}>{busy ? t('Un momento…') : t('Cambiar contraseña')}</button>
    </form>}
  </Modal>;
}

export function ChangePasswordButton({ email }: { email: string }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="button secondary" onClick={() => setOpen(true)}><KeyRound size={18} aria-hidden />{t('Cambiar contraseña')}</button>
    {open && <ChangePassword email={email} close={() => setOpen(false)} />}
  </>;
}

/** Se abre solo cuando la persona llega desde el enlace "Olvidé mi contraseña" del correo. */
export function PasswordRecovery() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(openedFromEmail);
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => { if (event === 'PASSWORD_RECOVERY') setOpen(true); });
    return () => subscription.unsubscribe();
  }, []);
  if (!open) return null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || busy) return;
    if (next.length < 8) { setError(t('La contraseña nueva necesita al menos 8 caracteres.')); return; }
    if (next !== again) { setError(t('Las contraseñas nuevas no son iguales.')); return; }
    setBusy(true); setError('');
    const { error: err } = await supabase.auth.updateUser({ password: next });
    setBusy(false);
    if (err) { setError(t('No se pudo cambiar la contraseña. El enlace pudo vencer: pide uno nuevo.')); return; }
    setDone(true);
    history.replaceState(null, '', window.location.pathname);
  };
  return <Modal title={t('Crea tu contraseña nueva')} close={() => setOpen(false)}>
    {done ? <>
      <p className="notice" role="status">{t('Listo. Tu contraseña se cambió. Ya puedes usar el panel.')}</p>
      <div className="modal-actions"><button type="button" className="button primary" onClick={() => setOpen(false)}>{t('Continuar')}</button></div>
    </> : <form onSubmit={e => void submit(e)}>
      <p className="modal-intro">{t('Escribe una contraseña nueva (mínimo 8 caracteres).')}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <PasswordField id="pw-recover" label={t('Contraseña nueva')} value={next} onChange={setNext} autoComplete="new-password" />
      <PasswordField id="pw-recover-again" label={t('Repite la contraseña nueva')} value={again} onChange={setAgain} autoComplete="new-password" />
      <button className="button primary" disabled={busy}>{busy ? t('Un momento…') : t('Guardar contraseña')}</button>
    </form>}
  </Modal>;
}
