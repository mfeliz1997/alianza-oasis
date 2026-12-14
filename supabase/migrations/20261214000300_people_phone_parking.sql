-- Para estar en Miembros hacen falta nombre y teléfono. Permite crear la ficha de una cuenta, una por una.
-- Auto y parqueo: los miembros tienen parqueo fijo; el de un visitante vale solo por un día.

alter table public.eh_people
  add column parking_spot text check (parking_spot is null or length(parking_spot) <= 10),
  add column car_type text check (car_type is null or length(car_type) <= 30),
  add column car_make text check (car_make is null or length(car_make) <= 40),
  add column car_model text check (car_model is null or length(car_model) <= 40),
  add column car_plate text check (car_plate is null or length(car_plate) <= 15);

create or replace function public.eh_save_person(p_church uuid, p_person jsonb) returns uuid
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
  v_family text := nullif(trim(coalesce(p_person->>'family','')),'');
  v_status text := coalesce(nullif(p_person->>'status',''),'member');
  v_ministries text[] := coalesce(array(select distinct left(trim(x),40) from jsonb_array_elements_text(coalesce(p_person->'ministries','[]'::jsonb)) x where trim(x) <> ''), '{}');
  v_account uuid;
  v_link uuid := nullif(p_person->>'user_id','')::uuid;
  v_spot text := nullif(upper(trim(coalesce(p_person->>'parking_spot',''))),'');
  v_car_type text := nullif(trim(coalesce(p_person->>'car_type','')),'');
  v_car_make text := nullif(trim(coalesce(p_person->>'car_make','')),'');
  v_car_model text := nullif(trim(coalesce(p_person->>'car_model','')),'');
  v_plate text := nullif(upper(trim(coalesce(p_person->>'car_plate',''))),'');
begin
  if not eh_private.can_edit(p_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  if length(v_name) not between 2 and 80 then raise exception 'Escribe un nombre válido.'; end if;
  if v_phone is null then raise exception 'El teléfono es obligatorio.'; end if;
  if v_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Revisa el teléfono.'; end if;
  if v_email is not null and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Revisa el correo.'; end if;
  if v_photo is not null and v_photo not like p_church::text || '/%' then raise exception 'Foto no válida.'; end if;
  if v_status = 'visitor' then v_spot := null; end if;
  if v_link is not null then
    if not exists(select 1 from public.eh_members where church_id=p_church and user_id=v_link and status='approved') then raise exception 'Esa cuenta no está activa.'; end if;
    if exists(select 1 from public.eh_people where church_id=p_church and user_id=v_link and id is distinct from v_id) then raise exception 'Esa cuenta ya tiene una ficha.'; end if;
  end if;
  if v_id is null then
    insert into public.eh_people(church_id,name,photo_path,phone,email,address,birthday,profession,ministries,notes,family,status,parking_spot,car_type,car_make,car_model,car_plate)
    values(p_church,v_name,v_photo,v_phone,v_email,v_address,v_birthday,v_profession,v_ministries,v_notes,v_family,v_status,v_spot,v_car_type,v_car_make,v_car_model,v_plate) returning id into v_id;
    if v_link is not null then update public.eh_people set user_id=v_link where id=v_id; v_account := v_link; end if;
  else
    update public.eh_people set name=v_name, photo_path=v_photo, phone=v_phone, email=v_email, address=v_address, birthday=v_birthday, profession=v_profession, ministries=v_ministries, notes=v_notes, family=v_family, status=v_status, parking_spot=v_spot, car_type=v_car_type, car_make=v_car_make, car_model=v_car_model, car_plate=v_plate, user_id=coalesce(user_id, v_link), updated_at=now()
    where id=v_id and church_id=p_church returning user_id into v_account;
    if not found then raise exception 'Persona no encontrada.'; end if;
  end if;
    -- Nombre y teléfono pasan también a su cuenta. Un editor no toca la cuenta de otro editor ni del administrador.
    if v_account is not null and (eh_private.is_admin(p_church, v_user) or not exists(select 1 from public.eh_members where church_id=p_church and user_id=v_account and role in ('admin','editor'))) then
      update public.eh_profiles set name=v_name, phone=coalesce(v_phone,phone), updated_at=now() where church_id=p_church and user_id=v_account;
      update public.eh_services set name=v_name, phone=coalesce(v_phone,phone), updated_at=now() where church_id=p_church and user_id=v_account;
  end if;
  return v_id;
end $$;

-- Agregar todos: solo las cuentas que ya tienen nombre y teléfono.
create or replace function public.eh_sync_accounts(p_church uuid, p_users uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := eh_private.verified_user(); a record; v_match uuid; v_count int := 0; v_phone text;
begin
  if not eh_private.can_edit(p_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  for a in
    select m.user_id, coalesce(nullif(trim(p.name),''),'Sin nombre') as name, p.phone, lower(u.email::text) as email
    from public.eh_members m
    join auth.users u on u.id=m.user_id
    left join public.eh_profiles p on p.church_id=m.church_id and p.user_id=m.user_id
    where m.church_id=p_church and m.status='approved' and m.user_id = any(p_users)
      and not exists(select 1 from public.eh_people e where e.church_id=p_church and e.user_id=m.user_id)
  loop
    -- Mismo correo, o mismo nombre sin que el teléfono lo contradiga. Ante varias opciones no adivina.
    select case when count(*)=1 then (array_agg(e.id))[1] end into v_match from public.eh_people e
    where e.church_id=p_church and e.user_id is null
      and ((a.email is not null and e.email=a.email) or (eh_private.norm(e.name)=eh_private.norm(a.name) and (e.phone is null or a.phone is null or e.phone=a.phone)));
    v_phone := coalesce(a.phone, (select phone from public.eh_people where id=v_match));
    if v_phone is null or length(a.name) < 2 or lower(a.name) in ('sin nombre','miembro') then continue; end if;
    if v_match is null then
      insert into public.eh_people(church_id,user_id,name,phone,email) values(p_church,a.user_id,a.name,a.phone,a.email);
    else
      update public.eh_people set user_id=a.user_id, name=a.name, phone=coalesce(a.phone,phone), email=coalesce(email,a.email), updated_at=now() where id=v_match;
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

create or replace function public.eh_import_people(p_church uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := eh_private.verified_user(); r jsonb; v_old public.eh_people%rowtype;
  v_name text; v_phone text; v_email text; v_address text; v_birthday date; v_profession text; v_notes text; v_family text; v_ministries text[];
  v_spot text; v_car_type text; v_car_make text; v_car_model text; v_plate text;
  v_added int := 0; v_updated int := 0; v_skipped int := 0;
begin
  if not eh_private.can_edit(p_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 1000 then raise exception 'Máximo 1000 filas por archivo.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      v_name := trim(coalesce(r->>'name',''));
      v_phone := nullif(trim(coalesce(r->>'phone','')),'');
      v_email := nullif(lower(trim(coalesce(r->>'email',''))),'');
      v_address := nullif(trim(coalesce(r->>'address','')),'');
      v_birthday := nullif(r->>'birthday','')::date;
      v_profession := nullif(trim(coalesce(r->>'profession','')),'');
      v_notes := nullif(trim(coalesce(r->>'notes','')),'');
      v_family := nullif(trim(coalesce(r->>'family','')),'');
      v_ministries := coalesce(array(select distinct left(trim(x),40) from jsonb_array_elements_text(coalesce(r->'ministries','[]'::jsonb)) x where trim(x) <> '' limit 12), '{}');
      if v_phone is null or v_phone !~ '^\+[1-9][0-9]{7,14}$' or length(v_name) < 2 then v_skipped := v_skipped + 1; continue; end if;
      v_spot := case when r->>'status' = 'visitor' then null else nullif(upper(trim(coalesce(r->>'parking_spot',''))),'') end;
      v_car_type := nullif(trim(coalesce(r->>'car_type','')),'');
      v_car_make := nullif(trim(coalesce(r->>'car_make','')),'');
      v_car_model := nullif(trim(coalesce(r->>'car_model','')),'');
      v_plate := nullif(upper(trim(coalesce(r->>'car_plate',''))),'');
      select * into v_old from public.eh_people e
      where e.church_id=p_church and eh_private.norm(e.name)=eh_private.norm(v_name) and (e.phone is null or v_phone is null or e.phone=v_phone)
      order by (e.phone = v_phone) desc nulls last limit 1;
      if v_old.id is null then
        insert into public.eh_people(church_id,name,phone,email,address,birthday,profession,ministries,notes,family,status,parking_spot,car_type,car_make,car_model,car_plate)
        values(p_church,v_name,v_phone,v_email,v_address,v_birthday,v_profession,v_ministries,v_notes,v_family,coalesce(nullif(r->>'status',''),'member'),v_spot,v_car_type,v_car_make,v_car_model,v_plate);
        v_added := v_added + 1;
      elsif (v_old.phone is null and v_phone is not null) or (v_old.email is null and v_email is not null) or (v_old.address is null and v_address is not null)
        or (v_old.birthday is null and v_birthday is not null) or (v_old.profession is null and v_profession is not null) or (v_old.notes is null and v_notes is not null)
        or (v_old.family is null and v_family is not null) or (v_old.ministries = '{}' and v_ministries <> '{}')
        or (v_old.parking_spot is null and v_spot is not null) or (v_old.car_type is null and v_car_type is not null) or (v_old.car_make is null and v_car_make is not null)
        or (v_old.car_model is null and v_car_model is not null) or (v_old.car_plate is null and v_plate is not null) then
        update public.eh_people set phone=coalesce(phone,v_phone), email=coalesce(email,v_email), address=coalesce(address,v_address), birthday=coalesce(birthday,v_birthday),
          profession=coalesce(profession,v_profession), notes=coalesce(notes,v_notes), family=coalesce(family,v_family),
          parking_spot=coalesce(parking_spot,v_spot), car_type=coalesce(car_type,v_car_type), car_make=coalesce(car_make,v_car_make), car_model=coalesce(car_model,v_car_model), car_plate=coalesce(car_plate,v_plate),
          ministries=case when ministries='{}' then v_ministries else ministries end, updated_at=now() where id=v_old.id;
        v_updated := v_updated + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
    exception when check_violation or invalid_datetime_format or datetime_field_overflow or not_null_violation then
      v_skipped := v_skipped + 1;
    end;
  end loop;
  return jsonb_build_object('added', v_added, 'updated', v_updated, 'skipped', v_skipped);
end $$;

-- ---------- Parqueo de visitantes: un número por persona y por día ----------
create table public.eh_parking_visits (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.eh_churches(id),
  person_id uuid not null references public.eh_people(id) on delete cascade,
  visit_date date not null,
  spot text not null check (length(spot) between 1 and 10),
  created_at timestamptz not null default now(),
  constraint eh_visit_spot_taken unique (church_id, visit_date, spot),
  constraint eh_visit_once unique (person_id, visit_date)
);
alter table public.eh_parking_visits enable row level security;
create policy visits_read on public.eh_parking_visits for select to authenticated using (eh_private.can_edit(church_id));
revoke all on public.eh_parking_visits from anon, authenticated;
grant select on public.eh_parking_visits to authenticated;

create function public.eh_set_visit(p_church uuid, p_person uuid, p_date date, p_spot text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := eh_private.verified_user(); v_spot text := upper(trim(coalesce(p_spot,'')));
begin
  if not eh_private.can_edit(p_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  if length(v_spot) not between 1 and 10 or p_date is null then raise exception 'Escribe el número de parqueo.'; end if;
  if not exists(select 1 from public.eh_people where id=p_person and church_id=p_church and status='visitor') then raise exception 'Solo los visitantes tienen parqueo por día.'; end if;
  if exists(select 1 from public.eh_people where church_id=p_church and status<>'visitor' and parking_spot=v_spot) then raise exception 'Ese parqueo es fijo de un miembro.'; end if;
  if exists(select 1 from public.eh_parking_visits where church_id=p_church and visit_date=p_date and spot=v_spot and person_id<>p_person) then raise exception 'Ese parqueo ya está ocupado ese día.'; end if;
  insert into public.eh_parking_visits(church_id,person_id,visit_date,spot) values(p_church,p_person,p_date,v_spot)
  on conflict on constraint eh_visit_once do update set spot=excluded.spot;
end $$;

create function public.eh_remove_visit(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := eh_private.verified_user(); v_church uuid;
begin
  select church_id into v_church from public.eh_parking_visits where id = p_id;
  if v_church is null or not eh_private.can_edit(v_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  delete from public.eh_parking_visits where id = p_id;
end $$;
revoke all on function public.eh_set_visit(uuid,uuid,date,text), public.eh_remove_visit(uuid) from public, anon, authenticated;
grant execute on function public.eh_set_visit(uuid,uuid,date,text), public.eh_remove_visit(uuid) to authenticated;

-- ---------- Arreglo: las fotos de miembros no se podían subir ----------
-- En la regla anterior "name" tomaba el nombre de la iglesia en vez del nombre del archivo.
drop policy eh_people_photos_read on storage.objects;
drop policy eh_people_photos_insert on storage.objects;
drop policy eh_people_photos_delete on storage.objects;
create policy eh_people_photos_read on storage.objects for select to authenticated using (bucket_id='eh-people' and exists(select 1 from public.eh_churches c where c.id::text = split_part(storage.objects.name,'/',1) and eh_private.can_edit(c.id)));
create policy eh_people_photos_insert on storage.objects for insert to authenticated with check (bucket_id='eh-people' and exists(select 1 from public.eh_churches c where c.id::text = split_part(storage.objects.name,'/',1) and eh_private.can_edit(c.id)));
create policy eh_people_photos_delete on storage.objects for delete to authenticated using (bucket_id='eh-people' and exists(select 1 from public.eh_churches c where c.id::text = split_part(storage.objects.name,'/',1) and eh_private.can_edit(c.id)));

-- ---------- Auditoría de cuentas creadas (solo la usa la función del servidor) ----------
create function public.eh_log_account(p_church uuid, p_actor uuid, p_target uuid, p_role text) returns void
language sql security definer set search_path = '' as $$
  insert into eh_private.audit_log(church_id, actor_id, target_id, action) values(p_church, p_actor, p_target, 'account_created_' || p_role);
$$;
revoke all on function public.eh_log_account(uuid,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.eh_log_account(uuid,uuid,uuid,text) to service_role;

-- ---------- El día y la hora de un evento son opcionales ----------
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.eh_posts'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%starts_at IS NOT NULL%' loop
    execute format('alter table public.eh_posts drop constraint %I', c.conname);
  end loop;
end $$;
