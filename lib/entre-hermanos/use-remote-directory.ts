'use client';
import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase, churchId } from './supabase';
import { emptyStore, type Lang, type Profile, type Store } from './directory';

export type Membership = { church_id: string; user_id: string; status: string; role: string };
type ServiceRow = { id: string; user_id: string; name: string; category: string; title: string; description: string; zone: string; phone: string; phone_is_whatsapp: boolean; whatsapp_number: string | null; availability: string; published: boolean; photo_url?: string | null; photos?: string[] | null; languages?: string[] | null; lang?: string | null; title_alt?: string | null; description_alt?: string | null };
export const fromService = (s: ServiceRow): Profile => ({ id: s.id, name: s.name, category: s.category, title: s.title, description: s.description, zone: s.zone, phone: s.phone, phoneIsWhatsApp: s.phone_is_whatsapp, whatsappDifferent: !s.phone_is_whatsapp && !!s.whatsapp_number, whatsappNumber: s.whatsapp_number || '', availability: s.availability, offering: s.published, photoUrl: s.photo_url || undefined, photos: s.photos || [], userId: s.user_id, languages: ((s.languages || ['es']).filter(l => l === 'es' || l === 'en') as Lang[]), lang: s.lang === 'en' ? 'en' : 'es', titleAlt: s.title_alt || '', descriptionAlt: s.description_alt || '' });

export function useRemoteDirectory() {
  const [store, setStore] = useState<Store>(emptyStore);
  const [user, setUser] = useState<User | null>(null);
  const [member, setMember] = useState<Membership | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    if (!supabase) return;
    try {
      const { data: { user: current }, error: userError } = await supabase.auth.getUser();
      if (userError && userError.name !== 'AuthSessionMissingError') throw userError;
      const { data: services, error: servicesError } = await supabase.from('eh_services').select('*').eq('church_id', churchId);
      if (servicesError) throw servicesError;
      let membership: Membership | null = null;
      let own: Profile | undefined;
      let favorites: string[] = [];
      const profiles = (services || []).map(s => fromService(s as ServiceRow));
      if (current) {
        const [{ data: m, error: me }, { data: p, error: pe }, { data: f, error: fe }] = await Promise.all([
          supabase.from('eh_members').select('*').eq('church_id', churchId).eq('user_id', current.id).maybeSingle(),
          supabase.from('eh_profiles').select('*').eq('church_id', churchId).eq('user_id', current.id).maybeSingle(),
          supabase.from('eh_favorites').select('service_id').eq('user_id', current.id),
        ]);
        if (me || pe || fe) throw me || pe || fe;
        membership = m;
        own = profiles.find((_, i) => services?.[i]?.user_id === current.id);
        if (!own && p) {
          own = { id: current.id, name: p.name, phone: p.phone || '', phoneIsWhatsApp: p.phone_is_whatsapp, whatsappDifferent: !!p.whatsapp_number, whatsappNumber: p.whatsapp_number || '', category: 'Electricidad', title: '', description: '', zone: '', offering: false, availability: 'Consultar disponibilidad' };
          profiles.push(own);
        }
        favorites = (f || []).map(v => v.service_id);
      }
      setUser(current); setMember(membership);
      setStore({ version: 1, profiles, sessionId: own?.id || null, favorites: own ? { [own.id]: favorites } : { visitor: favorites } });
      setError('');
    } catch { setError('No pudimos cargar el directorio. Inténtalo de nuevo.'); }
    finally { setReady(true); }
  }, []);
  useEffect(() => {
    if (!supabase) return;
    void reload();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) { setUser(null); setMember(null); setStore(emptyStore()); }
      setTimeout(() => void reload(), 0);
    });
    const refresh = () => void reload();
    window.addEventListener('focus', refresh);
    return () => { subscription.unsubscribe(); window.removeEventListener('focus', refresh); };
  }, [reload]);
  const save = async (profile: Profile) => {
    if (!supabase) return false;
    const { error } = await supabase.rpc('eh_save_service', { p_church: churchId, p_service: { ...profile, whatsappNumber: profile.whatsappDifferent ? profile.whatsappNumber : '' } });
    if (error) throw new Error(error.message);
    await reload(); return true;
  };
  const favorite = async (id: string, added: boolean) => {
    if (!supabase || !user) throw new Error('Inicia sesión para guardar servicios.');
    const { error } = added ? await supabase.from('eh_favorites').insert({ user_id: user.id, service_id: id }) : await supabase.from('eh_favorites').delete().eq('user_id', user.id).eq('service_id', id);
    if (error) throw new Error('No se pudo guardar el cambio.');
    await reload();
  };
  return { active: !!supabase, store, user, member, ready, error, reload, save, favorite };
}
