-- Varios administradores. Las acciones delicadas (eliminar personas, nombrar o quitar administradores)
-- necesitan la aprobación de MÁS de la mitad de los administradores. Con un solo administrador se hacen al instante.

create table public.eh_approvals (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.eh_churches(id) on delete cascade,
  action text not null check (action in ('delete_member','delete_record','make_admin','remove_admin')),
  target_user uuid references auth.users(id) on delete cascade,
  target_record uuid references public.eh_people(id) on delete cascade,
  new_role text check (new_role in ('member','viewer','editor')),
  target_name text not null check (length(target_name) between 1 and 160),
  requested_by uuid not null references auth.users(id) on delete cascade,
  requested_by_name text not null,
  approvals uuid[] not null default '{}',
  rejections uuid[] not null default '{}',
  status text not null default 'open' check (status in ('open','done','rejected','cancelled','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  decided_at timestamptz
);
create index eh_approvals_open on public.eh_approvals(church_id, status, created_at desc);
alter table public.eh_approvals enable row level security;
create policy approvals_read on public.eh_approvals for select to authenticated using (eh_private.is_admin(church_id));
revoke all on public.eh_approvals from anon, authenticated;
grant select on public.eh_approvals to authenticated;

-- Hace lo aprobado. Solo la llama settle_approval.
create function eh_private.run_approval(a public.eh_approvals, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if a.action = 'delete_member' then
  if exists(select 1 from public.eh_members where church_id=a.church_id and user_id=a.target_user and role='admin') then
   raise exception 'Primero hay que quitar el rol de administrador.'; end if;
  delete from public.eh_favorites where user_id=a.target_user or service_id in (select id from public.eh_services where church_id=a.church_id and user_id=a.target_user);
  delete from public.eh_services where church_id=a.church_id and user_id=a.target_user;
  delete from public.eh_profiles where church_id=a.church_id and user_id=a.target_user;
  delete from public.eh_members where church_id=a.church_id and user_id=a.target_user;
  insert into eh_private.audit_log(church_id,actor_id,target_id,action,detail) values(a.church_id,p_actor,null,'admin_deleted_member',left(a.target_name,160));
 elsif a.action = 'delete_record' then
  delete from public.eh_people where id=a.target_record and church_id=a.church_id;
 elsif a.action = 'make_admin' then
  if not exists(select 1 from auth.users where id=a.target_user and email_confirmed_at is not null) then raise exception 'Para ser administrador se necesita una cuenta con correo.'; end if;
  update public.eh_members set role='admin' where church_id=a.church_id and user_id=a.target_user and status='approved';
  if not found then raise exception 'Persona no encontrada o sin acceso activo.'; end if;
  insert into eh_private.audit_log(church_id,actor_id,target_id,action,detail) values(a.church_id,p_actor,a.target_user,'role_admin',left(a.target_name,160));
 elsif a.action = 'remove_admin' then
  if (select count(*) from public.eh_members where church_id=a.church_id and role='admin' and status='approved') <= 1 then raise exception 'Debe quedar al menos un administrador.'; end if;
  update public.eh_members set role=a.new_role where church_id=a.church_id and user_id=a.target_user and role='admin';
  if not found then raise exception 'Esa persona ya no es administradora.'; end if;
  insert into eh_private.audit_log(church_id,actor_id,target_id,action,detail) values(a.church_id,p_actor,a.target_user,'role_' || a.new_role,left(a.target_name,160));
 end if;
end $$;

-- Cuenta los votos de los administradores actuales: se necesita más de la mitad.
create function eh_private.settle_approval(p_id uuid, p_actor uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare a public.eh_approvals; v_admins uuid[]; n int; need int; v_yes int; v_no int;
begin
 select * into a from public.eh_approvals where id = p_id for update;
 if not found then raise exception 'Solicitud no encontrada.'; end if;
 if a.status <> 'open' then return a.status; end if;
 if a.expires_at < now() then update public.eh_approvals set status='expired', decided_at=now() where id=p_id; return 'expired'; end if;
 select coalesce(array_agg(m.user_id), '{}') into v_admins from public.eh_members m
  join auth.users u on u.id=m.user_id and u.email_confirmed_at is not null
  where m.church_id=a.church_id and m.status='approved' and m.role='admin';
 n := cardinality(v_admins); need := n / 2 + 1;
 select count(*) into v_yes from unnest(a.approvals) x where x = any(v_admins);
 select count(*) into v_no from unnest(a.rejections) x where x = any(v_admins);
 if v_yes >= need then
  perform eh_private.run_approval(a, p_actor);
  update public.eh_approvals set status='done', decided_at=now() where id=p_id;
  return 'done';
 elsif v_no > n - need then
  update public.eh_approvals set status='rejected', decided_at=now() where id=p_id;
  return 'rejected';
 end if;
 return 'open';
end $$;

create function public.eh_request_action(p_church uuid, p_action text, p_user uuid default null, p_record uuid default null, p_role text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := eh_private.verified_user(); v_name text; v_actor_name text; v_id uuid; v_role text;
begin
 if not eh_private.is_admin(p_church, v_actor) then raise exception 'Solo un administrador puede hacerlo.' using errcode='42501'; end if;
 if p_action not in ('delete_member','delete_record','make_admin','remove_admin') then raise exception 'Acción no válida.'; end if;
 select coalesce((select name from public.eh_profiles where church_id=p_church and user_id=v_actor), 'Administrador') into v_actor_name;
 if p_action = 'delete_record' then
  select name into v_name from public.eh_people where id=p_record and church_id=p_church;
  if v_name is null then raise exception 'Persona no encontrada.'; end if;
  p_user := null; p_role := null;
 else
  if p_user is null or p_user = v_actor then raise exception 'No puedes hacer esto contigo mismo.' using errcode='42501'; end if;
  select role into v_role from public.eh_members where church_id=p_church and user_id=p_user;
  if v_role is null then raise exception 'Persona no encontrada.'; end if;
  select coalesce((select name from public.eh_profiles where church_id=p_church and user_id=p_user), 'Sin nombre') into v_name;
  p_record := null;
  if p_action = 'delete_member' and v_role = 'admin' then raise exception 'Primero hay que quitar el rol de administrador.'; end if;
  if p_action = 'make_admin' then
   if v_role = 'admin' then raise exception 'Ya es administrador.'; end if;
   if not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null) then raise exception 'Para ser administrador se necesita una cuenta con correo.'; end if;
   p_role := null;
  elsif p_action = 'remove_admin' then
   if v_role <> 'admin' then raise exception 'Esa persona no es administradora.'; end if;
   if p_role not in ('member','viewer','editor') then raise exception 'Elige el nuevo rol.'; end if;
  else p_role := null;
  end if;
 end if;
 update public.eh_approvals set status='expired', decided_at=now() where church_id=p_church and status='open' and expires_at < now();
 if exists(select 1 from public.eh_approvals where church_id=p_church and status='open' and action=p_action and target_user is not distinct from p_user and target_record is not distinct from p_record) then
  raise exception 'Ya hay una solicitud abierta para esto.'; end if;
 insert into public.eh_approvals(church_id,action,target_user,target_record,new_role,target_name,requested_by,requested_by_name,approvals)
 values(p_church,p_action,p_user,p_record,p_role,left(v_name,160),v_actor,left(v_actor_name,80),array[v_actor]) returning id into v_id;
 insert into eh_private.audit_log(church_id,actor_id,target_id,action,detail) values(p_church,v_actor,p_user,'approval_requested',left(p_action || ': ' || v_name,160));
 return eh_private.settle_approval(v_id, v_actor);
end $$;

create function public.eh_vote_approval(p_id uuid, p_approve boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := eh_private.verified_user(); a public.eh_approvals; v_result text;
begin
 select * into a from public.eh_approvals where id = p_id for update;
 if not found or not eh_private.is_admin(a.church_id, v_actor) then raise exception 'Solicitud no encontrada.' using errcode='42501'; end if;
 if a.status <> 'open' then return a.status; end if;
 if p_approve then
  update public.eh_approvals set approvals = array(select distinct x from unnest(approvals || v_actor) x), rejections = array_remove(rejections, v_actor) where id = p_id;
 else
  update public.eh_approvals set rejections = array(select distinct x from unnest(rejections || v_actor) x), approvals = array_remove(approvals, v_actor) where id = p_id;
 end if;
 insert into eh_private.audit_log(church_id,actor_id,target_id,action,detail) values(a.church_id,v_actor,a.target_user,case when p_approve then 'approval_approved' else 'approval_rejected' end,left(a.action || ': ' || a.target_name,160));
 v_result := eh_private.settle_approval(p_id, v_actor);
 return v_result;
end $$;

create function public.eh_cancel_approval(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := eh_private.verified_user();
begin
 update public.eh_approvals set status='cancelled', decided_at=now() where id=p_id and requested_by=v_actor and status='open' and eh_private.is_admin(church_id, v_actor);
 if not found then raise exception 'No se pudo cancelar.'; end if;
end $$;

revoke all on function eh_private.run_approval(public.eh_approvals,uuid), eh_private.settle_approval(uuid,uuid) from public, anon, authenticated;
revoke all on function public.eh_request_action(uuid,text,uuid,uuid,text), public.eh_vote_approval(uuid,boolean), public.eh_cancel_approval(uuid) from public, anon;
grant execute on function public.eh_request_action(uuid,text,uuid,uuid,text), public.eh_vote_approval(uuid,boolean), public.eh_cancel_approval(uuid) to authenticated;

-- Los borrados directos ya no existen: todo pasa por una solicitud.
revoke execute on function public.eh_admin_delete_member(uuid,uuid), public.eh_delete_person(uuid) from authenticated;

-- Cambiar el rol de un administrador también necesita aprobación.
create or replace function public.eh_set_role(p_church uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := eh_private.verified_user();
begin
 if not eh_private.is_admin(p_church, v_actor) then raise exception 'Solo un administrador puede asignar roles.' using errcode='42501'; end if;
 if p_role not in ('member','viewer','editor') then raise exception 'Rol no válido.'; end if;
 if p_user = v_actor then raise exception 'No puedes cambiar tu propio rol.' using errcode='42501'; end if;
 if exists(select 1 from public.eh_members where church_id=p_church and user_id=p_user and role='admin') then
  raise exception 'Para cambiar a un administrador se necesita la aprobación de los demás administradores.' using errcode='42501'; end if;
 if p_role <> 'member' and not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null) then
  raise exception 'Para el equipo se necesita una cuenta con correo. Créala en "Agregar al equipo".';
 end if;
 update public.eh_members set role=p_role where church_id=p_church and user_id=p_user;
 if not found then raise exception 'Persona no encontrada.'; end if;
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_actor,p_user,'role_' || p_role);
end $$;

alter publication supabase_realtime add table public.eh_approvals;
