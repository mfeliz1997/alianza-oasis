-- Cambio de teléfono: un enlace de un solo uso que pasa la cuenta existente (perfil, servicio, guardados,
-- publicaciones) al teléfono nuevo. El teléfono viejo pierde el acceso. Solo para miembros comunes
-- (el equipo con correo y contraseña no usa esto).
alter table public.eh_invitations add column transfer_from uuid references auth.users(id) on delete set null;

create function public.eh_create_transfer_code(p_church uuid, p_user uuid, p_days int default 14)
 returns table(invitation_id uuid, code text, expires_at timestamptz, name text, phone text)
language plpgsql security definer set search_path = '' as $$
declare
 v_actor uuid := eh_private.verified_user();
 v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
 v_raw text := '';
 v_bytes bytea := extensions.gen_random_bytes(8);
 v_id uuid; v_expires timestamptz; v_name text; v_phone text;
begin
 if not eh_private.can_edit(p_church, v_actor) then raise exception 'No tienes permiso para crear enlaces.' using errcode='42501'; end if;
 if p_days not between 1 and 30 then raise exception 'Duración no válida.'; end if;
 if not exists(select 1 from public.eh_members where church_id=p_church and user_id=p_user and role='member') then
  raise exception 'Solo se puede para miembros comunes. El equipo entra con correo y contraseña.';
 end if;
 select p.name, p.phone into v_name, v_phone from public.eh_profiles p where p.church_id=p_church and p.user_id=p_user;
 for i in 0..7 loop
  v_raw := v_raw || substr(v_alphabet, (get_byte(v_bytes,i) % 31) + 1, 1);
 end loop;
 v_expires := now() + make_interval(days => p_days);
 -- Solo vale el enlace más reciente de esa persona.
 update public.eh_invitations i set revoked_at=now() where i.church_id=p_church and i.transfer_from=p_user and i.revoked_at is null and i.uses < i.max_uses;
 insert into public.eh_invitations(church_id, code_hash, label, phone, max_uses, expires_at, created_by, transfer_from)
 values(p_church, extensions.digest(v_raw,'sha256'), v_name, v_phone, 1, v_expires, v_actor, p_user)
 returning id into v_id;
 insert into eh_private.audit_log(church_id, actor_id, target_id, action) values(p_church, v_actor, p_user, 'transfer_link_created');
 return query select v_id, substr(v_raw,1,4) || '-' || substr(v_raw,5,4), v_expires, v_name, v_phone;
end $$;
revoke all on function public.eh_create_transfer_code(uuid,uuid,int) from public, anon;
grant execute on function public.eh_create_transfer_code(uuid,uuid,int) to authenticated;

create or replace function public.eh_redeem_code(p_church uuid, p_code text, p_name text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
 v_user uuid := eh_private.signed_in_user();
 v_status text;
 v_inv public.eh_invitations%rowtype;
 v_old public.eh_members%rowtype;
 v_attempts int;
 v_norm text := regexp_replace(upper(coalesce(p_code,'')), '[^A-Z0-9]', '', 'g');
 v_name text;
begin
 perform pg_advisory_xact_lock(hashtextextended(v_user::text || p_church::text, 0));
 select status into v_status from public.eh_members where church_id=p_church and user_id=v_user;
 if v_status is not null then return v_status; end if;
 if length(v_norm) not between 6 and 32 then return 'invalid_code'; end if;
 insert into eh_private.rate_limits(user_id,action,window_start,attempts) values(v_user,'join',now(),1)
 on conflict(user_id,action) do update set
  attempts = case when eh_private.rate_limits.window_start < now()-interval '1 hour' then 1 else eh_private.rate_limits.attempts+1 end,
  window_start = case when eh_private.rate_limits.window_start < now()-interval '1 hour' then now() else eh_private.rate_limits.window_start end
 returning attempts into v_attempts;
 delete from eh_private.code_failures where at < now()-interval '1 hour';
 if v_attempts > 10 or (select count(*) from eh_private.code_failures) > 60 then return 'rate_limited'; end if;
 select * into v_inv from public.eh_invitations where church_id=p_church and code_hash=extensions.digest(v_norm,'sha256') for update;
 if v_inv.id is null or v_inv.revoked_at is not null or v_inv.expires_at <= now() or v_inv.uses >= v_inv.max_uses then
  insert into eh_private.code_failures default values;
  return 'invalid_code';
 end if;

 if v_inv.transfer_from is not null then
  -- Enlace de cambio de teléfono: la cuenta de siempre pasa a esta sesión.
  select * into v_old from public.eh_members where church_id=p_church and user_id=v_inv.transfer_from for update;
  if v_old.user_id is null or v_old.role <> 'member' then
   insert into eh_private.code_failures default values;
   return 'invalid_code';
  end if;
  insert into eh_private.invitation_redemptions(invitation_id,user_id) values(v_inv.id,v_user);
  update public.eh_invitations set uses=uses+1 where id=v_inv.id;
  insert into public.eh_members(church_id,user_id,status,role,requested_at,reviewed_at,reviewed_by)
   values(p_church,v_user,v_old.status,'member',v_old.requested_at,now(),v_old.reviewed_by);
  update public.eh_profiles set user_id=v_user where church_id=p_church and user_id=v_old.user_id;
  update public.eh_services set user_id=v_user where church_id=p_church and user_id=v_old.user_id;
  update public.eh_shares set user_id=v_user where church_id=p_church and user_id=v_old.user_id;
  update public.eh_people set user_id=v_user where church_id=p_church and user_id=v_old.user_id;
  update public.eh_favorites set user_id=v_user where user_id=v_old.user_id;
  delete from public.eh_members where church_id=p_church and user_id=v_old.user_id;
  -- Los triggers anotaron el movimiento como si fuera un borrado o una edición: se quita ese ruido y queda una sola línea.
  delete from eh_private.audit_log where actor_id=v_user and created_at=now() and (action in ('member_deleted','service_updated') or action like 'share\_%');
  insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_user,v_old.user_id,'device_transferred');
  return v_old.status;
 end if;

 insert into eh_private.invitation_redemptions(invitation_id,user_id) values(v_inv.id,v_user);
 update public.eh_invitations set uses=uses+1 where id=v_inv.id;
 insert into public.eh_members(church_id,user_id,status) values(p_church,v_user,'approved');
 v_name := coalesce(nullif(left(trim(coalesce(p_name,'')),80),''), v_inv.label, 'Miembro');
 insert into public.eh_profiles(church_id,user_id,name,phone) values(p_church,v_user,v_name,v_inv.phone)
 on conflict(church_id,user_id) do update set name=excluded.name, updated_at=now();
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_user,v_user,'code_redeemed');
 return 'approved';
end $$;
