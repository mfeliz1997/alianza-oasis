-- Hermanos conectado con las cuentas de Entre Hermanos, estado, familia e importación desde Excel.

alter table public.eh_people
  add column user_id uuid,
  add column status text not null default 'member' check (status in ('member','visitor','inactive')),
  add column family text check (family is null or length(family) <= 60),
  add constraint eh_people_one_per_account unique (church_id, user_id),
  -- Si se elimina la cuenta, la ficha se conserva sin vínculo.
  add constraint eh_people_account foreign key (church_id, user_id) references public.eh_members(church_id, user_id) on delete set null (user_id);

-- Comparar nombres sin mayúsculas, acentos ni espacios de más.
create function eh_private.norm(p text) returns text
language sql immutable set search_path = '' as $$
  select translate(lower(regexp_replace(trim(coalesce(p,'')), '\s+', ' ', 'g')), 'áàäâéèëêíìïîóòöôúùüûñÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑ', 'aaaaeeeeiiiioooouuuunaaaaeeeeiiiioooouuuun')
$$;
revoke all on function eh_private.norm(text) from public;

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
begin
  if not eh_private.can_edit(p_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  if length(v_name) not between 2 and 80 then raise exception 'Escribe un nombre válido.'; end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Revisa el teléfono.'; end if;
  if v_email is not null and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Revisa el correo.'; end if;
  if v_photo is not null and v_photo not like p_church::text || '/%' then raise exception 'Foto no válida.'; end if;
  if v_id is null then
    insert into public.eh_people(church_id,name,photo_path,phone,email,address,birthday,profession,ministries,notes,family,status)
    values(p_church,v_name,v_photo,v_phone,v_email,v_address,v_birthday,v_profession,v_ministries,v_notes,v_family,v_status) returning id into v_id;
  else
    update public.eh_people set name=v_name, photo_path=v_photo, phone=v_phone, email=v_email, address=v_address, birthday=v_birthday, profession=v_profession, ministries=v_ministries, notes=v_notes, family=v_family, status=v_status, updated_at=now()
    where id=v_id and church_id=p_church returning user_id into v_account;
    if not found then raise exception 'Persona no encontrada.'; end if;
    -- Nombre y teléfono pasan también a su cuenta. Un editor no toca la cuenta de otro editor ni del administrador.
    if v_account is not null and (eh_private.is_admin(p_church, v_user) or not exists(select 1 from public.eh_members where church_id=p_church and user_id=v_account and role in ('admin','editor'))) then
      update public.eh_profiles set name=v_name, phone=coalesce(v_phone,phone), updated_at=now() where church_id=p_church and user_id=v_account;
      update public.eh_services set name=v_name, phone=coalesce(v_phone,phone), updated_at=now() where church_id=p_church and user_id=v_account;
    end if;
  end if;
  return v_id;
end $$;

-- Lo que la persona (o el panel) cambie en su cuenta se refleja en su ficha.
create function eh_private.sync_profile_to_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.eh_people set name=trim(new.name), phone=coalesce(new.phone,phone), updated_at=now()
  where church_id=new.church_id and user_id=new.user_id and (name is distinct from trim(new.name) or phone is distinct from coalesce(new.phone,phone));
  return new;
end $$;
revoke all on function eh_private.sync_profile_to_person() from public;
create trigger eh_profile_to_person after update of name, phone on public.eh_profiles for each row execute function eh_private.sync_profile_to_person();

-- Crea (o vincula, si ya estaba escrita) la ficha de las cuentas elegidas. Devuelve cuántas.
create function public.eh_sync_accounts(p_church uuid, p_users uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := eh_private.verified_user(); a record; v_match uuid; v_count int := 0;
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
    if v_match is null then
      insert into public.eh_people(church_id,user_id,name,phone,email) values(p_church,a.user_id,a.name,a.phone,a.email);
    else
      update public.eh_people set user_id=a.user_id, name=a.name, phone=coalesce(a.phone,phone), email=coalesce(email,a.email), updated_at=now() where id=v_match;
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Importación: agrega los nuevos; a los que ya están solo les llena lo que faltaba (nunca sobrescribe).
create function public.eh_import_people(p_church uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := eh_private.verified_user(); r jsonb; v_old public.eh_people%rowtype;
  v_name text; v_phone text; v_email text; v_address text; v_birthday date; v_profession text; v_notes text; v_family text; v_ministries text[];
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
      select * into v_old from public.eh_people e
      where e.church_id=p_church and eh_private.norm(e.name)=eh_private.norm(v_name) and (e.phone is null or v_phone is null or e.phone=v_phone)
      order by (e.phone = v_phone) desc nulls last limit 1;
      if v_old.id is null then
        insert into public.eh_people(church_id,name,phone,email,address,birthday,profession,ministries,notes,family,status)
        values(p_church,v_name,v_phone,v_email,v_address,v_birthday,v_profession,v_ministries,v_notes,v_family,coalesce(nullif(r->>'status',''),'member'));
        v_added := v_added + 1;
      elsif (v_old.phone is null and v_phone is not null) or (v_old.email is null and v_email is not null) or (v_old.address is null and v_address is not null)
        or (v_old.birthday is null and v_birthday is not null) or (v_old.profession is null and v_profession is not null) or (v_old.notes is null and v_notes is not null)
        or (v_old.family is null and v_family is not null) or (v_old.ministries = '{}' and v_ministries <> '{}') then
        update public.eh_people set phone=coalesce(phone,v_phone), email=coalesce(email,v_email), address=coalesce(address,v_address), birthday=coalesce(birthday,v_birthday),
          profession=coalesce(profession,v_profession), notes=coalesce(notes,v_notes), family=coalesce(family,v_family),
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

revoke all on function public.eh_sync_accounts(uuid,uuid[]), public.eh_import_people(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.eh_sync_accounts(uuid,uuid[]), public.eh_import_people(uuid,jsonb) to authenticated;
