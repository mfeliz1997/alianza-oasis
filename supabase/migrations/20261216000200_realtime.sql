-- Cambios en vivo: la web se actualiza sola cuando alguien publica o escribe.
-- Solo tablas cuyas filas ya puede leer cada persona por sus permisos (RLS); Realtime los respeta.
do $$
declare t text;
begin
  foreach t in array array['eh_posts','eh_shares','eh_contact_messages','eh_rsvps'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
