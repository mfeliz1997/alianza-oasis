-- Voluntarios y regalos entre hermanos.
-- kind: help_offer (quiero ayudar), help_need (necesito ayuda), gift (tengo algo para regalar).
-- Seguridad: solo miembros aprobados leen; solo funciones validadas escriben; límites por persona; moderación del equipo.

create table public.eh_shares (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null,
  user_id uuid not null,
  kind text not null check (kind in ('help_offer','help_need','gift')),
  name text not null check (length(trim(name)) between 2 and 80),
  title text not null check (length(trim(title)) between 4 and 100),
  description text not null check (length(trim(description)) between 10 and 500),
  zone text not null check (length(trim(zone)) between 2 and 300),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  phone_is_whatsapp boolean not null default true,
  whatsapp_number text check (whatsapp_number is null or whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'),
  photos text[] not null default '{}' check (cardinality(photos) <= 3),
  status text not null default 'open' check (status in ('open','done')),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '60 days',
  foreign key (church_id, user_id) references public.eh_members(church_id, user_id) on delete cascade
);
create index eh_shares_board on public.eh_shares(church_id, kind, created_at desc) where status = 'open' and not hidden;
create index eh_shares_owner on public.eh_shares(user_id, created_at desc);

alter table public.eh_shares enable row level security;
-- Lee: miembros aprobados (y solo publicaciones de miembros que siguen aprobados), su dueño y el equipo.
create policy shares_read on public.eh_shares for select to authenticated using (
  (status = 'open' and not hidden and expires_at > now() and eh_private.is_member(church_id) and eh_private.is_member(church_id, user_id))
  or user_id = (select auth.uid())
  or eh_private.can_view_admin(church_id)
);
-- Nadie escribe directo: todo pasa por las funciones de abajo.
revoke all on public.eh_shares from anon, authenticated;
grant select on public.eh_shares to authenticated;

create function public.eh_save_share(p_church uuid, p_share jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := eh_private.signed_in_user();
  v_id uuid := nullif(p_share->>'id','')::uuid;
  v_kind text := p_share->>'kind';
  v_phone text := nullif(trim(coalesce(p_share->>'phone','')),'');
  v_wa text := nullif(trim(coalesce(p_share->>'whatsappNumber','')),'');
  v_is_wa boolean := coalesce((p_share->>'phoneIsWhatsApp')::boolean, true);
  v_status text := coalesce(nullif(p_share->>'status',''), 'open');
  v_photos text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_share->'photos','[]'::jsonb))), '{}');
  v_photo text;
  v_owner uuid;
begin
  if not eh_private.is_member(p_church, v_user) then raise exception 'Tu acceso debe estar aprobado para publicar.' using errcode='42501'; end if;
  if v_kind is null or v_kind not in ('help_offer','help_need','gift') then raise exception 'Tipo no válido.'; end if;
  if v_status not in ('open','done') then raise exception 'Estado no válido.'; end if;
  if v_phone is null or v_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Revisa el teléfono.'; end if;
  if v_wa is not null and v_wa !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Revisa el WhatsApp.'; end if;
  if cardinality(v_photos) > 3 then raise exception 'Máximo 3 fotos.'; end if;
  -- Solo fotos subidas por esta misma persona a la carpeta de esta iglesia.
  foreach v_photo in array v_photos loop
    if v_photo !~ ('^https://[^/]+/storage/v1/object/public/eh-service-photos/' || p_church::text || '/' || v_user::text || '/[0-9a-f-]+\.jpg$') then raise exception 'Foto no válida.'; end if;
  end loop;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || 'share', 0));
  if v_id is null then
    if (select count(*) from public.eh_shares where user_id = v_user and created_at > now() - interval '1 day') >= 10 then raise exception 'Hoy ya publicaste mucho. Inténtalo mañana.' using errcode='P0001'; end if;
    if (select count(*) from public.eh_shares where user_id = v_user and status = 'open' and not hidden) >= 8 then raise exception 'Ya tienes 8 publicaciones abiertas. Marca alguna como lista o elimínala.' using errcode='P0001'; end if;
    insert into public.eh_shares(church_id,user_id,kind,name,title,description,zone,phone,phone_is_whatsapp,whatsapp_number,photos,status)
    values(p_church,v_user,v_kind,trim(p_share->>'name'),trim(p_share->>'title'),trim(p_share->>'description'),trim(p_share->>'zone'),v_phone,v_is_wa,case when v_is_wa then null else v_wa end,v_photos,v_status)
    returning id into v_id;
  else
    select user_id into v_owner from public.eh_shares where id = v_id and church_id = p_church for update;
    if v_owner is null or v_owner <> v_user then raise exception 'No tienes permiso.' using errcode='42501'; end if;
    update public.eh_shares set kind=v_kind, name=trim(p_share->>'name'), title=trim(p_share->>'title'), description=trim(p_share->>'description'), zone=trim(p_share->>'zone'), phone=v_phone, phone_is_whatsapp=v_is_wa, whatsapp_number=case when v_is_wa then null else v_wa end, photos=v_photos, status=v_status, updated_at=now(),
      expires_at = case when v_status = 'open' then greatest(expires_at, now() + interval '30 days') else expires_at end
    where id = v_id;
  end if;
  return v_id;
end $$;

-- El dueño o el equipo (administrador/editor) eliminan.
create function public.eh_delete_share(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := eh_private.signed_in_user(); v_church uuid; v_owner uuid;
begin
  select church_id, user_id into v_church, v_owner from public.eh_shares where id = p_id;
  if v_church is null then raise exception 'No se encontró la publicación.'; end if;
  if v_owner <> v_user and not eh_private.can_edit(v_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  delete from public.eh_shares where id = p_id;
end $$;

-- El equipo oculta o muestra una publicación sin borrarla.
create function public.eh_hide_share(p_id uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := eh_private.verified_user(); v_church uuid;
begin
  select church_id into v_church from public.eh_shares where id = p_id;
  if v_church is null then raise exception 'No se encontró la publicación.'; end if;
  if not eh_private.can_edit(v_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  update public.eh_shares set hidden = p_hidden, updated_at = now() where id = p_id;
end $$;

revoke all on function public.eh_save_share(uuid,jsonb), public.eh_delete_share(uuid), public.eh_hide_share(uuid,boolean) from public, anon, authenticated;
grant execute on function public.eh_save_share(uuid,jsonb), public.eh_delete_share(uuid), public.eh_hide_share(uuid,boolean) to authenticated;

-- Auditoría: quién publicó, ocultó o borró.
create function eh_private.audit_share() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_row public.eh_shares%rowtype;
begin
  if v_actor is null then return coalesce(new, old); end if;
  v_row := coalesce(new, old);
  insert into eh_private.audit_log(church_id, actor_id, target_id, action, detail)
  values(v_row.church_id, v_actor, case when exists(select 1 from auth.users where id = v_row.user_id) then v_row.user_id end,
    'share_' || case tg_op when 'INSERT' then 'created' when 'UPDATE' then case when new.hidden and not old.hidden then 'hidden' else 'updated' end else 'deleted' end,
    left(v_row.kind || ': ' || v_row.title, 160));
  return coalesce(new, old);
end $$;
revoke all on function eh_private.audit_share() from public;
create trigger eh_audit_shares after insert or update or delete on public.eh_shares for each row execute function eh_private.audit_share();
