-- Entre Hermanos: no existing tables or Auth users are modified.
create schema if not exists eh_private;
revoke all on schema eh_private from public, anon, authenticated;
create extension if not exists pgcrypto with schema extensions;

create table public.eh_churches (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (length(name) between 2 and 120),
  created_at timestamptz not null default now()
);
create table public.eh_members (
  church_id uuid not null references public.eh_churches(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  role text not null default 'member' check (role in ('member','admin')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  primary key(church_id,user_id)
);
create table public.eh_profiles (
  church_id uuid not null,
  user_id uuid not null,
  name text not null check (length(trim(name)) between 2 and 80),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  phone_is_whatsapp boolean not null default false,
  whatsapp_number text check (whatsapp_number is null or whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'),
  updated_at timestamptz not null default now(),
  primary key(church_id,user_id),
  foreign key(church_id,user_id) references public.eh_members(church_id,user_id) on delete cascade
);
create table public.eh_services (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null,
  user_id uuid not null,
  name text not null check (length(trim(name)) between 2 and 80),
  category text not null check (length(trim(category)) between 2 and 50),
  title text not null check (length(trim(title)) between 5 and 100),
  description text not null check (length(trim(description)) between 20 and 600),
  zone text not null check (length(trim(zone)) between 2 and 80),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  phone_is_whatsapp boolean not null default false,
  whatsapp_number text check (whatsapp_number is null or whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'),
  availability text not null default 'Consultar disponibilidad' check (length(availability) between 1 and 80),
  published boolean not null default false,
  contact_consent_at timestamptz,
  updated_at timestamptz not null default now(),
  unique(church_id,user_id),
  foreign key(church_id,user_id) references public.eh_members(church_id,user_id) on delete cascade,
  check (not published or contact_consent_at is not null)
);
create table public.eh_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  service_id uuid not null references public.eh_services(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id,service_id)
);
create table public.eh_invitations (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.eh_churches(id),
  code_hash bytea not null unique,
  email text,
  max_uses int not null default 1 check (max_uses between 1 and 100),
  uses int not null default 0 check (uses >= 0 and uses <= max_uses),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create table eh_private.invitation_redemptions (
  invitation_id uuid not null references public.eh_invitations(id),
  user_id uuid not null references auth.users(id),
  redeemed_at timestamptz not null default now(),
  primary key(invitation_id,user_id)
);
create table eh_private.rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  attempts int not null,
  primary key(user_id,action)
);
create table eh_private.audit_log (
  id bigint generated always as identity primary key,
  church_id uuid not null references public.eh_churches(id),
  actor_id uuid not null references auth.users(id),
  target_id uuid references auth.users(id),
  action text not null,
  created_at timestamptz not null default now()
);
create table eh_private.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.eh_churches(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check(kind in ('membership_requested','membership_approved','membership_rejected','membership_suspended')),
  created_at timestamptz not null default now(),
  attempts int not null default 0,
  lease_token uuid,
  leased_until timestamptz,
  sent_at timestamptz,
  failed_at timestamptz
);
create index eh_services_directory on public.eh_services(church_id,category,zone) where published;
create index eh_members_user on public.eh_members(user_id);
create index eh_outbox_pending on eh_private.notification_outbox(created_at) where sent_at is null;

create function eh_private.is_member(p_church uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.eh_members where church_id=p_church and user_id=p_user and status='approved')
$$;
create function eh_private.is_admin(p_church uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.eh_members where church_id=p_church and user_id=p_user and status='approved' and role='admin')
$$;
create function eh_private.verified_user() returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := auth.uid();
begin
 if v_id is null or not exists(select 1 from auth.users where id=v_id and email_confirmed_at is not null and email is not null) then
  raise exception 'Verifica tu correo para continuar.' using errcode='42501';
 end if;
 return v_id;
end $$;

alter table public.eh_churches enable row level security;
alter table public.eh_members enable row level security;
alter table public.eh_profiles enable row level security;
alter table public.eh_services enable row level security;
alter table public.eh_favorites enable row level security;
alter table public.eh_invitations enable row level security;
alter table eh_private.invitation_redemptions enable row level security;
alter table eh_private.rate_limits enable row level security;
alter table eh_private.audit_log enable row level security;
alter table eh_private.notification_outbox enable row level security;

create policy church_read on public.eh_churches for select to anon,authenticated using(true);
create policy member_read on public.eh_members for select to authenticated using(user_id=(select auth.uid()) or eh_private.is_admin(church_id));
create policy profile_read on public.eh_profiles for select to authenticated using(user_id=(select auth.uid()) or eh_private.is_admin(church_id));
create policy service_read on public.eh_services for select to anon,authenticated
 using((published and eh_private.is_member(church_id,user_id)) or user_id=(select auth.uid()) or eh_private.is_admin(church_id));
create policy favorite_read on public.eh_favorites for select to authenticated using(user_id=(select auth.uid()));
create policy favorite_insert on public.eh_favorites for insert to authenticated
 with check(user_id=(select auth.uid()) and exists(select 1 from public.eh_services s where s.id=service_id and s.published and eh_private.is_member(s.church_id) and eh_private.is_member(s.church_id,s.user_id)));
create policy favorite_delete on public.eh_favorites for delete to authenticated using(user_id=(select auth.uid()));
create policy invitation_read on public.eh_invitations for select to authenticated using(eh_private.is_admin(church_id));

revoke all on public.eh_churches,public.eh_members,public.eh_profiles,public.eh_services,public.eh_favorites,public.eh_invitations from anon,authenticated;
grant select on public.eh_churches,public.eh_services to anon,authenticated;
grant select on public.eh_members,public.eh_profiles,public.eh_invitations to authenticated;
grant select,insert,delete on public.eh_favorites to authenticated;
grant usage on schema eh_private to anon,authenticated;
revoke all on all tables in schema eh_private from anon,authenticated;
revoke all on all functions in schema eh_private from public;
grant execute on function eh_private.is_member(uuid,uuid),eh_private.is_admin(uuid,uuid) to anon,authenticated;

create function public.eh_request_membership(p_church uuid,p_name text,p_phone text,p_invite text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
 v_user uuid := eh_private.verified_user();
 v_email text;
 v_status text;
 v_invite public.eh_invitations%rowtype;
 v_attempts int;
begin
 if length(trim(p_name)) not between 2 and 80 or p_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Revisa tu nombre y teléfono.'; end if;
 if not exists(select 1 from public.eh_churches where id=p_church) then raise exception 'Iglesia no encontrada.'; end if;
 -- Serialize concurrent membership requests before consuming an invitation.
 perform pg_advisory_xact_lock(hashtextextended(v_user::text || p_church::text,0));
 select status into v_status from public.eh_members where church_id=p_church and user_id=v_user;
 if v_status in ('approved','suspended','rejected') then return v_status; end if;
 if v_status='pending' and (p_invite is null or trim(p_invite)='') then return v_status; end if;
 -- Invalid codes return a value so the rate-limit write is committed.
 insert into eh_private.rate_limits(user_id,action,window_start,attempts) values(v_user,'join',now(),1)
 on conflict(user_id,action) do update set attempts=case when eh_private.rate_limits.window_start < now()-interval '1 hour' then 1 else eh_private.rate_limits.attempts+1 end,
 window_start=case when eh_private.rate_limits.window_start < now()-interval '1 hour' then now() else eh_private.rate_limits.window_start end returning attempts into v_attempts;
 if v_attempts>10 then return 'rate_limited'; end if;
 v_status := 'pending';
 if p_invite is not null and trim(p_invite)<>'' then
  select * into v_invite from public.eh_invitations where church_id=p_church and code_hash=extensions.digest(upper(trim(p_invite)),'sha256') for update;
  select lower(email) into v_email from auth.users where id=v_user;
  if v_invite.id is null or v_invite.revoked_at is not null or v_invite.expires_at<=now() or v_invite.uses>=v_invite.max_uses or (v_invite.email is not null and v_invite.email<>v_email) then return 'invalid_invitation'; end if;
  insert into eh_private.invitation_redemptions(invitation_id,user_id) values(v_invite.id,v_user);
  update public.eh_invitations set uses=uses+1 where id=v_invite.id;
  v_status := 'approved';
 end if;
 insert into public.eh_members(church_id,user_id,status) values(p_church,v_user,v_status)
 on conflict(church_id,user_id) do update set status=excluded.status;
 insert into public.eh_profiles(church_id,user_id,name,phone) values(p_church,v_user,trim(p_name),p_phone)
 on conflict(church_id,user_id) do update set name=excluded.name,phone=excluded.phone,updated_at=now();
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_user,v_user,'membership_' || v_status);
 insert into eh_private.notification_outbox(church_id,user_id,kind) values(p_church,v_user,case when v_status='approved' then 'membership_approved' else 'membership_requested' end);
 return v_status;
end $$;

create function public.eh_create_invitation(p_church uuid,p_email text default null,p_max_uses int default 1,p_days int default 7)
 returns table(invitation_id uuid,code text,expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare v_user uuid:=eh_private.verified_user(); v_code text; v_id uuid; v_expires timestamptz;
begin
 if not eh_private.is_admin(p_church,v_user) then raise exception 'Solo un administrador puede crear invitaciones.' using errcode='42501'; end if;
 if p_max_uses not between 1 and 100 or p_days not between 1 and 30 then raise exception 'Límites de invitación no válidos.'; end if;
 if p_email is not null and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Correo no válido.'; end if;
 v_code:=upper(encode(extensions.gen_random_bytes(16),'hex'));
 v_expires:=now()+make_interval(days=>p_days);
 insert into public.eh_invitations(church_id,code_hash,email,max_uses,expires_at,created_by)
 values(p_church,extensions.digest(v_code,'sha256'),lower(trim(p_email)),p_max_uses,v_expires,v_user) returning id into v_id;
 insert into eh_private.audit_log(church_id,actor_id,action) values(p_church,v_user,'invitation_created');
 return query select v_id,v_code,v_expires;
end $$;
create function public.eh_revoke_invitation(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid:=eh_private.verified_user(); v_church uuid;
begin
 select church_id into v_church from public.eh_invitations where id=p_id;
 if not eh_private.is_admin(v_church,v_user) then raise exception 'Acceso denegado.' using errcode='42501'; end if;
 update public.eh_invitations set revoked_at=now() where id=p_id;
 insert into eh_private.audit_log(church_id,actor_id,action) values(v_church,v_user,'invitation_revoked');
end $$;
create function public.eh_review_membership(p_church uuid,p_user uuid,p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid:=eh_private.verified_user(); v_member public.eh_members%rowtype;
begin
 if not eh_private.is_admin(p_church,v_actor) then raise exception 'Acceso denegado.' using errcode='42501'; end if;
 if p_status not in ('approved','rejected','suspended') then raise exception 'Estado no válido.'; end if;
 select * into v_member from public.eh_members where church_id=p_church and user_id=p_user for update;
 if v_member.user_id is null then raise exception 'Solicitud no encontrada.'; end if;
 if v_member.role='admin' then raise exception 'Los administradores se gestionan desde el servidor.'; end if;
 if v_member.status=p_status then return; end if;
 update public.eh_members set status=p_status,reviewed_at=now(),reviewed_by=v_actor where church_id=p_church and user_id=p_user;
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_actor,p_user,'membership_' || p_status);
 insert into eh_private.notification_outbox(church_id,user_id,kind) values(p_church,p_user,'membership_' || p_status);
end $$;

create function public.eh_save_service(p_church uuid,p_service jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid:=eh_private.verified_user(); v_id uuid; v_published boolean:=coalesce((p_service->>'offering')::boolean,false);
begin
 if not eh_private.is_member(p_church,v_user) then raise exception 'Tu acceso debe estar aprobado para publicar.' using errcode='42501'; end if;
 insert into public.eh_profiles(church_id,user_id,name,phone,phone_is_whatsapp,whatsapp_number)
 values(p_church,v_user,trim(p_service->>'name'),p_service->>'phone',coalesce((p_service->>'phoneIsWhatsApp')::boolean,false),nullif(p_service->>'whatsappNumber',''))
 on conflict(church_id,user_id) do update set name=excluded.name,phone=excluded.phone,phone_is_whatsapp=excluded.phone_is_whatsapp,whatsapp_number=excluded.whatsapp_number,updated_at=now();
 insert into public.eh_services(church_id,user_id,name,category,title,description,zone,phone,phone_is_whatsapp,whatsapp_number,availability,published,contact_consent_at)
 values(p_church,v_user,trim(p_service->>'name'),trim(p_service->>'category'),trim(p_service->>'title'),trim(p_service->>'description'),trim(p_service->>'zone'),p_service->>'phone',coalesce((p_service->>'phoneIsWhatsApp')::boolean,false),nullif(p_service->>'whatsappNumber',''),coalesce(nullif(p_service->>'availability',''),'Consultar disponibilidad'),v_published,case when v_published then now() else null end)
 on conflict(church_id,user_id) do update set name=excluded.name,category=excluded.category,title=excluded.title,description=excluded.description,zone=excluded.zone,phone=excluded.phone,phone_is_whatsapp=excluded.phone_is_whatsapp,whatsapp_number=excluded.whatsapp_number,availability=excluded.availability,published=excluded.published,contact_consent_at=excluded.contact_consent_at,updated_at=now()
 returning id into v_id;
 return v_id;
end $$;

-- Outbox access is service-role only; caller identity must be verified by the Edge Function.
create function public.eh_claim_notifications(p_actor uuid) returns table(id uuid,lease_token uuid,kind text,church_name text,member_name text,member_email text,member_phone text)
language plpgsql security definer set search_path = '' as $$
begin
 return query with picked as (
 select n.id from eh_private.notification_outbox n
 where n.sent_at is null and n.attempts<5 and (n.leased_until is null or n.leased_until<now())
 and (n.user_id=p_actor or eh_private.is_admin(n.church_id,p_actor))
 order by n.created_at for update skip locked limit 5
 ), leased as (
 update eh_private.notification_outbox n set lease_token=gen_random_uuid(),leased_until=now()+interval '2 minutes',attempts=n.attempts+1
 from picked where n.id=picked.id returning n.*
 ) select l.id,l.lease_token,l.kind,c.name,p.name,u.email,p.phone from leased l
 join public.eh_churches c on c.id=l.church_id
 join public.eh_profiles p on p.church_id=l.church_id and p.user_id=l.user_id
 join auth.users u on u.id=l.user_id;
end $$;
create function public.eh_finish_notification(p_id uuid,p_lease uuid,p_success boolean) returns void
language sql security definer set search_path = '' as $$
 update eh_private.notification_outbox set sent_at=case when p_success then now() else sent_at end,failed_at=case when not p_success then now() else failed_at end,
 leased_until=case when p_success then null else now()+interval '5 minutes' end
 where id=p_id and lease_token=p_lease
$$;

revoke all on function public.eh_request_membership(uuid,text,text,text),public.eh_create_invitation(uuid,text,int,int),public.eh_revoke_invitation(uuid),public.eh_review_membership(uuid,uuid,text),public.eh_save_service(uuid,jsonb),public.eh_claim_notifications(uuid),public.eh_finish_notification(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.eh_request_membership(uuid,text,text,text),public.eh_create_invitation(uuid,text,int,int),public.eh_revoke_invitation(uuid),public.eh_review_membership(uuid,uuid,text),public.eh_save_service(uuid,jsonb) to authenticated;
grant execute on function public.eh_claim_notifications(uuid),public.eh_finish_notification(uuid,uuid,boolean) to service_role;

insert into public.eh_churches(id,slug,name) values('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','alianza-oasis','Alianza Oasis');
