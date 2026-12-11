-- Acceso por código corto: la persona escribe un código y entra (sesión anónima de Supabase).
-- Requiere activar "Allow anonymous sign-ins" en Authentication > Providers.
-- El directorio deja de ser público: solo miembros aprobados lo ven.

alter table public.eh_invitations add column if not exists label text check (label is null or length(label) <= 80);
alter table public.eh_profiles alter column phone drop not null;

create table if not exists eh_private.code_failures (at timestamptz not null default now());
alter table eh_private.code_failures enable row level security;
revoke all on eh_private.code_failures from anon, authenticated;

-- Cualquier sesión válida (incluida la anónima). Los permisos reales los dan is_member/is_admin.
create function eh_private.signed_in_user() returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := auth.uid();
begin
 if v_id is null or not exists(select 1 from auth.users where id=v_id) then
  raise exception 'Inicia sesión para continuar.' using errcode='42501';
 end if;
 return v_id;
end $$;
revoke all on function eh_private.signed_in_user() from public;

-- Código fácil de leer y teclear: 8 letras/números sin O,0,I,1,L. Se muestra como XXXX-XXXX.
create function public.eh_create_invite_code(p_church uuid, p_label text default null, p_days int default 14)
 returns table(invitation_id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
 v_user uuid := eh_private.verified_user();
 v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
 v_raw text := '';
 v_bytes bytea := extensions.gen_random_bytes(8);
 v_id uuid; v_expires timestamptz;
begin
 if not eh_private.is_admin(p_church, v_user) then raise exception 'Solo un administrador puede crear códigos.' using errcode='42501'; end if;
 if p_days not between 1 and 30 then raise exception 'Duración no válida.'; end if;
 for i in 0..7 loop
  v_raw := v_raw || substr(v_alphabet, (get_byte(v_bytes,i) % 31) + 1, 1);
 end loop;
 v_expires := now() + make_interval(days => p_days);
 insert into public.eh_invitations(church_id, code_hash, label, max_uses, expires_at, created_by)
 values(p_church, extensions.digest(v_raw,'sha256'), nullif(left(trim(coalesce(p_label,'')),80),''), 1, v_expires, v_user)
 returning id into v_id;
 insert into eh_private.audit_log(church_id, actor_id, action) values(p_church, v_user, 'invitation_created');
 return query select v_id, substr(v_raw,1,4) || '-' || substr(v_raw,5,4), v_expires;
end $$;

create function public.eh_redeem_code(p_church uuid, p_code text, p_name text default null) returns text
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
 -- Límite por sesión y límite global (las sesiones anónimas son baratas de crear).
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
 insert into public.eh_profiles(church_id,user_id,name) values(p_church,v_user,v_name)
 on conflict(church_id,user_id) do update set name=excluded.name, updated_at=now();
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_user,v_user,'code_redeemed');
 return 'approved';
end $$;

-- Publicar o editar el servicio no exige correo: basta ser miembro aprobado (se valida dentro).
create or replace function public.eh_save_service(p_church uuid,p_service jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid:=eh_private.signed_in_user(); v_id uuid; v_published boolean:=coalesce((p_service->>'offering')::boolean,false);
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

-- Directorio cerrado: solo miembros aprobados (o el dueño / administrador).
drop policy service_read on public.eh_services;
create policy service_read on public.eh_services for select to authenticated
 using((published and eh_private.is_member(church_id) and eh_private.is_member(church_id,user_id)) or user_id=(select auth.uid()) or eh_private.is_admin(church_id));
revoke select on public.eh_services from anon;

revoke all on function public.eh_create_invite_code(uuid,text,int), public.eh_redeem_code(uuid,text,text) from public, anon;
grant execute on function public.eh_create_invite_code(uuid,text,int), public.eh_redeem_code(uuid,text,text) to authenticated;
