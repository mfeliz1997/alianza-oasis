-- Foto de quien hizo cada movimiento de la auditoría (solo administrador).
create function public.eh_admin_audit_photos(p_church uuid, p_ids bigint[])
returns table(id bigint, actor_photo text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not eh_private.is_admin(p_church, auth.uid()) then raise exception 'Solo el administrador puede ver la auditoría.' using errcode='42501'; end if;
  return query
    select a.id, p.photo_url
    from eh_private.audit_log a
    join public.eh_profiles p on p.church_id = a.church_id and p.user_id = a.actor_id
    where a.church_id = p_church and a.id = any(p_ids[1:500]) and p.photo_url is not null;
end $$;
revoke all on function public.eh_admin_audit_photos(uuid, bigint[]) from public, anon;
grant execute on function public.eh_admin_audit_photos(uuid, bigint[]) to authenticated;
