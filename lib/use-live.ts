'use client';

import { useEffect, useRef } from 'react';
import { supabase } from '@/lib/entre-hermanos/supabase';

/**
 * Mantiene una pantalla al día sin recargar la página.
 * Vuelve a cargar los datos: (1) al instante cuando cambia una de las tablas indicadas (Supabase Realtime,
 * que respeta los permisos de cada persona), (2) al volver a la app o recuperar internet y
 * (3) cada `every` ms mientras la pantalla está visible, como respaldo (por ejemplo, para borrados).
 */
export function useLive(load: () => unknown, tables: string[] = [], every = 30000) {
  const fn = useRef(load);
  useEffect(() => { fn.current = load; });
  const key = tables.join(',');
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => { if (document.visibilityState === 'visible') void Promise.resolve(fn.current()).catch(() => {}); };
    const soon = () => { clearTimeout(timer); timer = setTimeout(run, 400); };
    const back = () => { if (document.visibilityState === 'visible') soon(); };
    const interval = setInterval(run, every);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    window.addEventListener('online', back);
    const client = supabase;
    const channel = client && key ? tables.reduce((c, table) => c.on('postgres_changes', { event: '*', schema: 'public', table }, soon),
      client.channel(`live-${key}-${Math.random().toString(36).slice(2, 8)}`)).subscribe() : null;
    return () => {
      clearTimeout(timer); clearInterval(interval);
      document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); window.removeEventListener('online', back);
      if (client && channel) void client.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, every]);
}
