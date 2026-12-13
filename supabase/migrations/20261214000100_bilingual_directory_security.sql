-- 1) Publicaciones en español e inglés (fotos, fecha y lugar propios por idioma).
-- 2) Directorio interno de hermanos (solo administrador y editor).
-- 3) Seguridad: los permisos del panel exigen una cuenta con correo verificado.

-- ---------- Seguridad del equipo ----------
-- Una sesión anónima (la que entra con código) nunca puede tener permisos de equipo.
create or replace function eh_private.is_admin(p_church uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.eh_members m join auth.users u on u.id=m.user_id and u.email_confirmed_at is not null
  where m.church_id=p_church and m.user_id=p_user and m.status='approved' and m.role='admin')
$$;
create or replace function eh_private.can_view_admin(p_church uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.eh_members m join auth.users u on u.id=m.user_id and u.email_confirmed_at is not null
  where m.church_id=p_church and m.user_id=p_user and m.status='approved' and m.role in ('admin','editor','viewer'))
$$;
create or replace function eh_private.can_edit(p_church uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.eh_members m join auth.users u on u.id=m.user_id and u.email_confirmed_at is not null
  where m.church_id=p_church and m.user_id=p_user and m.status='approved' and m.role in ('admin','editor'))
$$;

create or replace function public.eh_set_role(p_church uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := eh_private.verified_user();
begin
 if not eh_private.is_admin(p_church, v_actor) then raise exception 'Solo un administrador puede asignar roles.' using errcode='42501'; end if;
 if p_role not in ('member','viewer','editor') then raise exception 'Rol no válido. Solo hay un administrador.'; end if;
 if p_user = v_actor then raise exception 'No puedes cambiar tu propio rol.' using errcode='42501'; end if;
 if p_role <> 'member' and not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null) then
  raise exception 'Para el equipo se necesita una cuenta con correo. Créala en "Agregar al equipo".';
 end if;
 update public.eh_members set role=p_role where church_id=p_church and user_id=p_user;
 if not found then raise exception 'Persona no encontrada.'; end if;
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_actor,p_user,'role_' || p_role);
end $$;

-- ---------- Publicaciones en dos idiomas ----------
alter table public.eh_posts
  add column title_en text check (title_en is null or length(trim(title_en)) between 3 and 120),
  add column description_en text check (description_en is null or length(trim(description_en)) between 1 and 2000),
  add column photos_en text[] not null default '{}' check (cardinality(photos_en) <= 10),
  add column starts_at_en timestamptz,
  add column location_en text check (location_en is null or length(location_en) <= 160);

create or replace function public.eh_save_post(p_church uuid, p_post jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := eh_private.verified_user();
  v_id uuid := nullif(p_post->>'id','')::uuid;
  v_photos text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_post->'photos','[]'::jsonb))), '{}');
  v_photos_en text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_post->'photos_en','[]'::jsonb))), '{}');
  v_max int := coalesce(nullif(p_post->>'max_per_person','')::int, 10);
  v_title_en text := nullif(trim(coalesce(p_post->>'title_en','')),'');
  v_desc_en text := nullif(trim(coalesce(p_post->>'description_en','')),'');
  v_loc_en text := nullif(trim(coalesce(p_post->>'location_en','')),'');
  v_starts_en timestamptz := nullif(p_post->>'starts_at_en','')::timestamptz;
begin
  if not eh_private.can_edit(p_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  if v_id is null then
    insert into public.eh_posts(church_id,kind,title,description,photos,starts_at,location,visibility,rsvp_enabled,capacity,max_per_person,published,created_by,title_en,description_en,photos_en,starts_at_en,location_en)
    values(p_church, p_post->>'kind', trim(p_post->>'title'), trim(p_post->>'description'), v_photos, nullif(p_post->>'starts_at','')::timestamptz, nullif(trim(coalesce(p_post->>'location','')),''), coalesce(p_post->>'visibility','public'), coalesce((p_post->>'rsvp_enabled')::boolean,false), nullif(p_post->>'capacity','')::int, v_max, coalesce((p_post->>'published')::boolean,true), v_user, v_title_en, v_desc_en, v_photos_en, v_starts_en, v_loc_en)
    returning id into v_id;
  else
    update public.eh_posts set kind=p_post->>'kind', title=trim(p_post->>'title'), description=trim(p_post->>'description'), photos=v_photos, starts_at=nullif(p_post->>'starts_at','')::timestamptz, location=nullif(trim(coalesce(p_post->>'location','')),''), visibility=coalesce(p_post->>'visibility','public'), rsvp_enabled=coalesce((p_post->>'rsvp_enabled')::boolean,false), capacity=nullif(p_post->>'capacity','')::int, max_per_person=v_max, published=coalesce((p_post->>'published')::boolean,true), title_en=v_title_en, description_en=v_desc_en, photos_en=v_photos_en, starts_at_en=v_starts_en, location_en=v_loc_en, updated_at=now()
    where id=v_id and church_id=p_church;
    if not found then raise exception 'No se encontró la publicación.'; end if;
  end if;
  insert into eh_private.audit_log(church_id,actor_id,action) values(p_church,v_user,'post_saved');
  return v_id;
end $$;

drop function public.eh_get_post(text);
create function public.eh_get_post(p_slug text)
 returns table(id uuid, kind text, slug text, title text, description text, photos text[], starts_at timestamptz, location text, visibility text, rsvp_enabled boolean, capacity int, seats_taken int, max_per_person int, title_en text, description_en text, photos_en text[], starts_at_en timestamptz, location_en text)
language sql stable security definer set search_path = '' as $$
  select p.id,p.kind,p.slug,p.title,p.description,p.photos,p.starts_at,p.location,p.visibility,p.rsvp_enabled,p.capacity,
         coalesce((select sum(r.guests)::int from public.eh_rsvps r where r.post_id=p.id),0), p.max_per_person,
         p.title_en,p.description_en,p.photos_en,p.starts_at_en,p.location_en
  from public.eh_posts p
  where p.slug = p_slug and p.published
    and (p.visibility in ('public','link') or (p.visibility='members' and eh_private.is_member(p.church_id)))
$$;
revoke all on function public.eh_get_post(text) from public, anon, authenticated;
grant execute on function public.eh_get_post(text) to anon, authenticated;

-- El registro se cierra cuando llega la hora (la más tarde de los dos idiomas).
create or replace function public.eh_rsvp(p_slug text, p_name text, p_phone text, p_guests int default 1) returns text
language plpgsql security definer set search_path = '' as $$
declare v_post public.eh_posts%rowtype; v_taken int;
begin
  select * into v_post from public.eh_posts where slug = p_slug and published for update;
  if v_post.id is null or not v_post.rsvp_enabled then return 'closed'; end if;
  if v_post.visibility = 'members' and not eh_private.is_member(v_post.church_id) then return 'closed'; end if;
  if greatest(v_post.starts_at, v_post.starts_at_en) <= now() then return 'closed'; end if;
  if length(trim(coalesce(p_name,''))) not between 2 and 80 or coalesce(p_phone,'') !~ '^\+[1-9][0-9]{7,14}$' or coalesce(p_guests,0) not between 1 and 10 then return 'invalid'; end if;
  if (select count(*) from public.eh_rsvps where post_id = v_post.id and created_at > now() - interval '1 minute') > 30 then return 'busy'; end if;
  if exists(select 1 from public.eh_rsvps where post_id = v_post.id and phone = p_phone) then return 'already'; end if;
  if p_guests > v_post.max_per_person then return 'too_many'; end if;
  select coalesce(sum(guests),0) into v_taken from public.eh_rsvps where post_id = v_post.id;
  if v_post.capacity is not null and v_taken + p_guests > v_post.capacity then return 'full'; end if;
  insert into public.eh_rsvps(post_id,name,phone,guests) values(v_post.id,trim(p_name),p_phone,p_guests);
  return 'ok';
end $$;

-- ---------- Directorio interno de hermanos ----------
create table public.eh_people (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.eh_churches(id),
  name text not null check (length(trim(name)) between 2 and 80),
  photo_path text check (photo_path is null or length(photo_path) <= 200),
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (email is null or length(email) <= 254),
  address text check (address is null or length(address) <= 200),
  birthday date,
  profession text check (profession is null or length(profession) <= 80),
  ministries text[] not null default '{}' check (cardinality(ministries) <= 12),
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index eh_people_list on public.eh_people(church_id, name);
alter table public.eh_people enable row level security;
create policy people_read on public.eh_people for select to authenticated using (eh_private.can_edit(church_id));
revoke all on public.eh_people from anon, authenticated;
grant select on public.eh_people to authenticated;

create function public.eh_save_person(p_church uuid, p_person jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := eh_private.verified_user();
  v_id uuid := nullif(p_person->>'id','')::uuid;
  v_name text := trim(coalesce(p_person->>'name',''));
  v_phone text := nullif(trim(coalesce(p_person->>'phone','')),'');
  v_email text := nullif(lower(trim(coalesce(p_person->>'email',''))),'');
  v_photo text := nullif(p_person->>'photo_path','');
  v_address text := nullif(trim(coalesce(p_person->>'address','')),'');
  v_birthday date := nullif(p_person->>'birthday','')::date;
  v_profession text := nullif(trim(coalesce(p_person->>'profession','')),'');
  v_notes text := nullif(trim(coalesce(p_person->>'notes','')),'');
  v_ministries text[] := coalesce(array(select distinct left(trim(x),40) from jsonb_array_elements_text(coalesce(p_person->'ministries','[]'::jsonb)) x where trim(x) <> ''), '{}');
begin
  if not eh_private.can_edit(p_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  if length(v_name) not between 2 and 80 then raise exception 'Escribe un nombre válido.'; end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Revisa el teléfono.'; end if;
  if v_email is not null and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Revisa el correo.'; end if;
  if v_photo is not null and v_photo not like p_church::text || '/%' then raise exception 'Foto no válida.'; end if;
  if v_id is null then
    insert into public.eh_people(church_id,name,photo_path,phone,email,address,birthday,profession,ministries,notes)
    values(p_church,v_name,v_photo,v_phone,v_email,v_address,v_birthday,v_profession,v_ministries,v_notes) returning id into v_id;
  else
    update public.eh_people set name=v_name, photo_path=v_photo, phone=v_phone, email=v_email, address=v_address, birthday=v_birthday, profession=v_profession, ministries=v_ministries, notes=v_notes, updated_at=now()
    where id=v_id and church_id=p_church;
    if not found then raise exception 'Persona no encontrada.'; end if;
  end if;
  return v_id;
end $$;

-- Borrar es solo del administrador: la información no se puede recuperar.
create function public.eh_delete_person(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := eh_private.verified_user(); v_church uuid;
begin
  select church_id into v_church from public.eh_people where id = p_id;
  if v_church is null or not eh_private.is_admin(v_church, v_user) then raise exception 'Solo el administrador puede eliminar.' using errcode='42501'; end if;
  delete from public.eh_people where id = p_id;
end $$;
revoke all on function public.eh_save_person(uuid,jsonb), public.eh_delete_person(uuid) from public, anon, authenticated;
grant execute on function public.eh_save_person(uuid,jsonb), public.eh_delete_person(uuid) to authenticated;

-- La auditoría también cubre el directorio de hermanos.
create function eh_private.audit_person() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid();
begin
 if v_actor is null then return coalesce(new, old); end if;
 insert into eh_private.audit_log(church_id, actor_id, action, detail)
  values(coalesce(new.church_id, old.church_id), v_actor, 'person_' || case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end, coalesce(new.name, old.name));
 return coalesce(new, old);
end $$;
revoke all on function eh_private.audit_person() from public;
create trigger eh_audit_people after insert or update or delete on public.eh_people for each row execute function eh_private.audit_person();

-- Fotos PRIVADAS: solo se ven con un enlace firmado que pide el administrador o editor.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('eh-people','eh-people',false,3145728,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy eh_people_photos_read on storage.objects for select to authenticated
 using (bucket_id='eh-people' and exists(select 1 from public.eh_churches c where c.id::text = split_part(name,'/',1) and eh_private.can_edit(c.id)));
create policy eh_people_photos_insert on storage.objects for insert to authenticated
 with check (bucket_id='eh-people' and exists(select 1 from public.eh_churches c where c.id::text = split_part(name,'/',1) and eh_private.can_edit(c.id)));
create policy eh_people_photos_delete on storage.objects for delete to authenticated
 using (bucket_id='eh-people' and exists(select 1 from public.eh_churches c where c.id::text = split_part(name,'/',1) and eh_private.can_edit(c.id)));
