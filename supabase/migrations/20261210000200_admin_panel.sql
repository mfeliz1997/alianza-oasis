-- Panel de administración: roles (admin/editor/viewer/member), fotos, teléfono en la invitación y edición de miembros.
alter table public.eh_members drop constraint eh_members_role_check;
alter table public.eh_members add constraint eh_members_role_check check (role in ('member','viewer','editor','admin'));
-- Solo puede haber un administrador por iglesia.
create unique index eh_one_admin_per_church on public.eh_members(church_id) where role = 'admin';

-- viewer: solo mira el panel. editor: edita personas y crea códigos. admin: además asigna roles.
create function eh_private.can_view_admin(p_church uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.eh_members where church_id=p_church and user_id=p_user and status='approved' and role in ('admin','editor','viewer'))
$$;
create function eh_private.can_edit(p_church uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.eh_members where church_id=p_church and user_id=p_user and status='approved' and role in ('admin','editor'))
$$;
revoke all on function eh_private.can_view_admin(uuid,uuid), eh_private.can_edit(uuid,uuid) from public;
grant execute on function eh_private.can_view_admin(uuid,uuid), eh_private.can_edit(uuid,uuid) to anon, authenticated;

drop policy member_read on public.eh_members;
create policy member_read on public.eh_members for select to authenticated using(user_id=(select auth.uid()) or eh_private.can_view_admin(church_id));
drop policy profile_read on public.eh_profiles;
create policy profile_read on public.eh_profiles for select to authenticated using(user_id=(select auth.uid()) or eh_private.can_view_admin(church_id));
drop policy service_read on public.eh_services;
create policy service_read on public.eh_services for select to authenticated
 using((published and eh_private.is_member(church_id) and eh_private.is_member(church_id,user_id)) or user_id=(select auth.uid()) or eh_private.can_view_admin(church_id));
drop policy invitation_read on public.eh_invitations;
create policy invitation_read on public.eh_invitations for select to authenticated using(eh_private.can_view_admin(church_id));

alter table public.eh_profiles add column if not exists photo_url text check (photo_url is null or length(photo_url) <= 500);
alter table public.eh_services add column if not exists photo_url text check (photo_url is null or length(photo_url) <= 500);
alter table public.eh_invitations add column if not exists phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$');

drop function public.eh_create_invite_code(uuid,text,int);
create function public.eh_create_invite_code(p_church uuid, p_label text default null, p_days int default 14, p_phone text default null)
 returns table(invitation_id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
 v_user uuid := eh_private.verified_user();
 v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
 v_raw text := '';
 v_bytes bytea := extensions.gen_random_bytes(8);
 v_id uuid; v_expires timestamptz;
begin
 if not eh_private.can_edit(p_church, v_user) then raise exception 'No tienes permiso para crear códigos.' using errcode='42501'; end if;
 if p_days not between 1 and 30 then raise exception 'Duración no válida.'; end if;
 if p_phone is not null and p_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Revisa el teléfono.'; end if;
 for i in 0..7 loop
  v_raw := v_raw || substr(v_alphabet, (get_byte(v_bytes,i) % 31) + 1, 1);
 end loop;
 v_expires := now() + make_interval(days => p_days);
 insert into public.eh_invitations(church_id, code_hash, label, phone, max_uses, expires_at, created_by)
 values(p_church, extensions.digest(v_raw,'sha256'), nullif(left(trim(coalesce(p_label,'')),80),''), p_phone, 1, v_expires, v_user)
 returning id into v_id;
 insert into eh_private.audit_log(church_id, actor_id, action) values(p_church, v_user, 'invitation_created');
 return query select v_id, substr(v_raw,1,4) || '-' || substr(v_raw,5,4), v_expires;
end $$;
revoke all on function public.eh_create_invite_code(uuid,text,int,text) from public, anon;
grant execute on function public.eh_create_invite_code(uuid,text,int,text) to authenticated;

-- El canje copia el teléfono que el administrador dejó en la invitación.
create or replace function public.eh_redeem_code(p_church uuid, p_code text, p_name text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
 v_user uuid := eh_private.signed_in_user();
 v_status text;
 v_inv public.eh_invitations%rowtype;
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
 insert into eh_private.invitation_redemptions(invitation_id,user_id) values(v_inv.id,v_user);
 update public.eh_invitations set uses=uses+1 where id=v_inv.id;
 insert into public.eh_members(church_id,user_id,status) values(p_church,v_user,'approved');
 v_name := coalesce(nullif(left(trim(coalesce(p_name,'')),80),''), v_inv.label, 'Miembro');
 insert into public.eh_profiles(church_id,user_id,name,phone) values(p_church,v_user,v_name,v_inv.phone)
 on conflict(church_id,user_id) do update set name=excluded.name, updated_at=now();
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_user,v_user,'code_redeemed');
 return 'approved';
end $$;

-- El administrador edita nombre, teléfono, foto y servicio de cualquier miembro.
create function public.eh_admin_update_member(p_church uuid, p_user uuid, p_name text, p_phone text, p_photo text, p_service jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := eh_private.verified_user(); v_phone text := nullif(trim(coalesce(p_phone,'')),''); v_photo text := nullif(trim(coalesce(p_photo,'')),'');
begin
 if not eh_private.can_edit(p_church, v_actor) then raise exception 'Acceso denegado.' using errcode='42501'; end if;
 if not exists(select 1 from public.eh_members where church_id=p_church and user_id=p_user) then raise exception 'Persona no encontrada.'; end if;
 if exists(select 1 from public.eh_members where church_id=p_church and user_id=p_user and role in ('admin','editor')) and not eh_private.is_admin(p_church, v_actor) then raise exception 'Solo un administrador puede editar a un editor o administrador.' using errcode='42501'; end if;
 if length(trim(coalesce(p_name,''))) not between 2 and 80 then raise exception 'Escribe un nombre válido.'; end if;
 if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Revisa el teléfono.'; end if;
 insert into public.eh_profiles(church_id,user_id,name,phone,photo_url) values(p_church,p_user,trim(p_name),v_phone,v_photo)
 on conflict(church_id,user_id) do update set name=excluded.name, phone=excluded.phone, photo_url=excluded.photo_url, updated_at=now();
 if p_service is not null then
  if v_phone is null then raise exception 'Para tener un servicio necesita un teléfono.'; end if;
  insert into public.eh_services(church_id,user_id,name,category,title,description,zone,phone,phone_is_whatsapp,whatsapp_number,availability,published,contact_consent_at,photo_url)
  values(p_church,p_user,trim(p_name),trim(p_service->>'category'),trim(p_service->>'title'),trim(p_service->>'description'),trim(p_service->>'zone'),v_phone,coalesce((p_service->>'phoneIsWhatsApp')::boolean,true),nullif(p_service->>'whatsappNumber',''),coalesce(nullif(p_service->>'availability',''),'Consultar disponibilidad'),coalesce((p_service->>'offering')::boolean,false),case when coalesce((p_service->>'offering')::boolean,false) then now() else null end,v_photo)
  on conflict(church_id,user_id) do update set name=excluded.name,category=excluded.category,title=excluded.title,description=excluded.description,zone=excluded.zone,phone=excluded.phone,phone_is_whatsapp=excluded.phone_is_whatsapp,whatsapp_number=excluded.whatsapp_number,availability=excluded.availability,published=excluded.published,contact_consent_at=case when excluded.published then coalesce(public.eh_services.contact_consent_at, now()) else null end,photo_url=excluded.photo_url,updated_at=now();
 else
  update public.eh_services set name=trim(p_name), phone=coalesce(v_phone,phone), photo_url=v_photo, updated_at=now() where church_id=p_church and user_id=p_user;
 end if;
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_actor,p_user,'admin_updated_member');
end $$;
revoke all on function public.eh_admin_update_member(uuid,uuid,text,text,text,jsonb) from public, anon;
grant execute on function public.eh_admin_update_member(uuid,uuid,text,text,text,jsonb) to authenticated;

-- Fotos: lectura pública por enlace (nombres aleatorios); solo administradores suben o borran.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('eh-photos','eh-photos',true,3145728,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy eh_photos_insert on storage.objects for insert to authenticated
 with check (bucket_id='eh-photos' and exists(select 1 from public.eh_members where user_id=(select auth.uid()) and role in ('admin','editor') and status='approved'));
create policy eh_photos_update on storage.objects for update to authenticated
 using (bucket_id='eh-photos' and exists(select 1 from public.eh_members where user_id=(select auth.uid()) and role in ('admin','editor') and status='approved'));
create policy eh_photos_delete on storage.objects for delete to authenticated
 using (bucket_id='eh-photos' and exists(select 1 from public.eh_members where user_id=(select auth.uid()) and role in ('admin','editor') and status='approved'));

-- Revisar acceso (activar/desactivar): editores solo sobre miembros y viewers.
create or replace function public.eh_review_membership(p_church uuid,p_user uuid,p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid:=eh_private.verified_user(); v_member public.eh_members%rowtype;
begin
 if not eh_private.can_edit(p_church,v_actor) then raise exception 'Acceso denegado.' using errcode='42501'; end if;
 if p_status not in ('approved','rejected','suspended') then raise exception 'Estado no válido.'; end if;
 select * into v_member from public.eh_members where church_id=p_church and user_id=p_user for update;
 if v_member.user_id is null then raise exception 'Solicitud no encontrada.'; end if;
 if v_member.user_id = v_actor then raise exception 'No puedes cambiar tu propio acceso.'; end if;
 if v_member.role='admin' then raise exception 'Primero quita el rol de administrador.'; end if;
 if v_member.role='editor' and not eh_private.is_admin(p_church,v_actor) then raise exception 'Solo un administrador puede cambiar a un editor.' using errcode='42501'; end if;
 if v_member.status=p_status then return; end if;
 update public.eh_members set status=p_status,reviewed_at=now(),reviewed_by=v_actor where church_id=p_church and user_id=p_user;
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_actor,p_user,'membership_' || p_status);
end $$;

-- Solo administradores asignan roles. Nadie cambia su propio rol (evita quedarse sin administradores).
create function public.eh_set_role(p_church uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := eh_private.verified_user();
begin
 if not eh_private.is_admin(p_church, v_actor) then raise exception 'Solo un administrador puede asignar roles.' using errcode='42501'; end if;
 if p_role not in ('member','viewer','editor') then raise exception 'Rol no válido. Solo hay un administrador.'; end if;
 if p_user = v_actor then raise exception 'No puedes cambiar tu propio rol.' using errcode='42501'; end if;
 update public.eh_members set role=p_role where church_id=p_church and user_id=p_user;
 if not found then raise exception 'Persona no encontrada.'; end if;
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_actor,p_user,'role_' || p_role);
end $$;

-- Tabla de usuarios para el panel (incluye el correo de quienes tienen cuenta).
create function public.eh_admin_people(p_church uuid)
 returns table(user_id uuid, name text, phone text, photo_url text, email text, role text, status text, requested_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not eh_private.can_view_admin(p_church, auth.uid()) then raise exception 'Acceso denegado.' using errcode='42501'; end if;
 return query select m.user_id, coalesce(p.name,'Sin nombre'), p.phone, p.photo_url, u.email::text, m.role, m.status, m.requested_at
  from public.eh_members m left join public.eh_profiles p on p.church_id=m.church_id and p.user_id=m.user_id
  join auth.users u on u.id=m.user_id where m.church_id=p_church order by m.requested_at;
end $$;
revoke all on function public.eh_set_role(uuid,uuid,text), public.eh_admin_people(uuid) from public, anon;
grant execute on function public.eh_set_role(uuid,uuid,text), public.eh_admin_people(uuid) to authenticated;
