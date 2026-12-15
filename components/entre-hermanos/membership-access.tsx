'use client';
import { useEffect, useState } from 'react';
import { supabase, churchId } from '@/lib/entre-hermanos/supabase';
import type { User } from '@supabase/supabase-js';
import type { Membership } from '@/lib/entre-hermanos/use-remote-directory';
import { useLanguage } from '@/components/entre-hermanos/language-provider';
import { Eye, EyeOff } from 'lucide-react';

// Pantalla de entrada: una sola caja para el código de invitación.
export function CodeGate({ member, refresh }: { member: Membership | null; refresh: () => Promise<void> }) {
  const { t } = useLanguage();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const url = new URL(window.location.href);
    const token = url.searchParams.get('invite');
    if (token) {
      const formatted = format(token);
      setCode(formatted); url.searchParams.delete('invite'); window.history.replaceState(null, '', url.toString());
      // Entra de una vez con el código del enlace.
      if (formatted.replace('-', '').length === 8) void redeem(formatted);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const format = (v: string) => { const c = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c; };
  const blocked = member?.status === 'rejected' || member?.status === 'suspended';
  const submit = (e: React.FormEvent) => { e.preventDefault(); void redeem(code); };
  const redeem = async (code: string) => {
    if (!supabase) return;
    setBusy(true); setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { const { error: anon } = await supabase.auth.signInAnonymously(); if (anon) throw new Error('No pudimos conectar. Revisa tu internet e inténtalo de nuevo.'); }
      const { data: status, error: rpc } = await supabase.rpc('eh_redeem_code', { p_church: churchId, p_code: code });
      if (rpc) throw new Error('No pudimos conectar. Revisa tu internet e inténtalo de nuevo.');
      if (status === 'invalid_code') throw new Error('Ese código no es correcto. Revísalo o pídele uno nuevo a tu iglesia.');
      if (status === 'rate_limited') throw new Error('Demasiados intentos. Espera un rato e inténtalo otra vez.');
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'No pudimos conectar. Inténtalo de nuevo.'); }
    finally { setBusy(false); }
  };
  return <form className="gate-form" onSubmit={submit}>
    {blocked && <p className="form-error" role="alert">{t('Tu acceso no está activo. Habla con el administrador de tu iglesia.')}</p>}
    {error && <p className="form-error" role="alert">{t(error)}</p>}
    <label className="field">{t('Escribe tu código')}<input className="code-input" autoComplete="off" autoCapitalize="characters" spellCheck={false} required inputMode="text" maxLength={9} placeholder="ABCD-2345" value={code} onChange={e => setCode(format(e.target.value))} /><small>{t('Es el código que te dio tu iglesia. Solo lo escribes una vez.')}</small></label>
    <button className="button primary big" disabled={busy || code.replace('-', '').length < 8}>{t(busy ? 'Un momento…' : 'Entrar')}</button>
  </form>;
}

// Solo para administradores: correo y contraseña (la cuenta se crea en el panel de Supabase).
export function MembershipAccess({ user, refresh }: { user: User | null; refresh: () => Promise<void> }) {
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState(false);
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action(); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar la acción.'); } finally { setBusy(false); } };
  if (user?.email) return <div className="access-panel">
    <p className="signed-in">{t('Sesión iniciada:')} <strong>{user.email}</strong></p>
    <button className="button secondary" disabled={busy} onClick={() => void run(async () => { await supabase?.auth.signOut(); await refresh(); })}>{t('Cerrar sesión')}</button>
  </div>;
  if (forgot) return <div className="access-panel">
    <p>{t('Escribe tu correo y te enviamos un enlace para crear una contraseña nueva.')}</p>
    {error && <p className="form-error" role="alert">{t(error)}</p>}
    {sent ? <p className="notice" role="status">{t('Si ese correo tiene una cuenta, te enviamos un enlace. Revisa tu correo (y la carpeta de spam).')}</p> :
    <form onSubmit={e => { e.preventDefault(); void run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/admin` });
      if (err && err.status !== 400 && err.status !== 422) throw new Error('No pudimos enviar el enlace. Inténtalo en unos minutos.');
      setSent(true);
    }); }}>
      <label className="field">{t('Tu correo')}<input type="email" autoComplete="email" required maxLength={254} disabled={busy} value={email} onChange={e => setEmail(e.target.value)} /></label>
      <button disabled={busy} className="button primary">{t(busy ? 'Un momento…' : 'Enviar enlace')}</button>
    </form>}
    <button type="button" className="text-button" onClick={() => { setForgot(false); setSent(false); setError(''); }}>{t('Volver a entrar')}</button>
  </div>;
  return <div className="access-panel">
    <p>{t('Solo para administradores.')}</p>
    {error && <p className="form-error" role="alert">{t(error)}</p>}
    <form onSubmit={e => { e.preventDefault(); void run(async () => {
      if (!supabase) return;
      const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (err) throw new Error('Correo o contraseña incorrectos.');
      await refresh();
    }); }}>
      <label className="field">{t('Tu correo')}<input type="email" autoComplete="email" required maxLength={254} disabled={busy} value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label className="field" htmlFor="admin-password">{t('Contraseña')}</label>
      <div className="password-box"><input id="admin-password" type={show ? 'text' : 'password'} autoComplete="current-password" required maxLength={128} disabled={busy} value={password} onChange={e => setPassword(e.target.value)} /><button type="button" className="eye-button" aria-label={t(show ? 'Ocultar contraseña' : 'Ver contraseña')} aria-pressed={show} onClick={() => setShow(v => !v)}>{show ? <EyeOff size={24} /> : <Eye size={24} />}</button></div>
      <button disabled={busy} className="button primary">{t(busy ? 'Un momento…' : 'Entrar')}</button>
      <button type="button" className="text-button" onClick={() => { setForgot(true); setError(''); }}>{t('Olvidé mi contraseña')}</button>
    </form>
  </div>;
}
