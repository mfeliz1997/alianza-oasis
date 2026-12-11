-- Auditoría: quién publicó, editó o eliminó qué. Solo la ve el administrador.
alter table eh_private.audit_log add column if not exists detail text;

-- Triggers: capturan toda escritura sin depender de cada función. Solo registran si hay una sesión (auth.uid()).
create function eh_private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_row jsonb; v_action text; v_church uuid; v_target uuid; v_detail text;
begin
 if v_actor is null then return coalesce(new, old); end if;
 v_row := to_jsonb(coalesce(new, old));
 v_church := (v_row->>'church_id')::uuid;
 if tg_table_name = 'eh_services' then
  v_action := 'service_' || case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end;
  v_target := (v_row->>'user_id')::uuid; v_detail := v_row->>'title';
 elsif tg_table_name = 'eh_posts' then
  v_action := case v_row->>'kind' when 'event' then 'event_' else 'announcement_' end || case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end;
  v_detail := v_row->>'title';
 else -- eh_members: solo el borrado
  v_action := 'member_deleted'; v_target := (v_row->>'user_id')::uuid;
  select p.name into v_detail from public.eh_profiles p where p.church_id = old.church_id and p.user_id = old.user_id;
 end if;
 insert into eh_private.audit_log(church_id, actor_id, target_id, action, detail)
  values(v_church, v_actor, case when exists(select 1 from auth.users where id = v_target) then v_target end, v_action, left(v_detail, 160));
 return coalesce(new, old);
end $$;
create trigger eh_audit_services after insert or update or delete on public.eh_services for each row execute function eh_private.audit_row();
create trigger eh_audit_posts after insert or update or delete on public.eh_posts for each row execute function eh_private.audit_row();
create trigger eh_audit_members_delete before delete on public.eh_members for each row execute function eh_private.audit_row();

-- Lectura (solo administrador). Las acciones antiguas que ahora cubren los triggers se ocultan desde esta migración para no duplicar.
do $do$ begin
 execute format($f$
  create function public.eh_admin_audit(p_church uuid, p_limit int default 100, p_before bigint default null)
  returns table(id bigint, created_at timestamptz, action text, actor_name text, actor_email text, target_name text, detail text)
  language plpgsql stable security definer set search_path = '' as $b$
  begin
   if not eh_private.is_admin(p_church, auth.uid()) then raise exception 'Solo el administrador puede ver la auditoría.' using errcode='42501'; end if;
   return query
    select a.id, a.created_at, a.action,
     coalesce(ap.name, 'Sin nombre'), u.email::text,
     tp.name, a.detail
    from eh_private.audit_log a
    left join public.eh_profiles ap on ap.church_id = a.church_id and ap.user_id = a.actor_id
    left join auth.users u on u.id = a.actor_id
    left join public.eh_profiles tp on tp.church_id = a.church_id and tp.user_id = a.target_id
    where a.church_id = p_church
     and (p_before is null or a.id < p_before)
     and not (a.created_at >= %L::timestamptz and a.action in ('post_saved','post_deleted','admin_deleted_service','admin_deleted_member'))
    order by a.id desc limit least(greatest(coalesce(p_limit,100),1),500);
  end $b$
 $f$, now());
end $do$;
revoke all on function public.eh_admin_audit(uuid,int,bigint) from public, anon;
grant execute on function public.eh_admin_audit(uuid,int,bigint) to authenticated;
