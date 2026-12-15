-- Publicar en español, en inglés o en los dos: el texto principal tiene su idioma (lang) y, si la persona quiere, una versión en el otro idioma.
alter table public.eh_services
  add column lang text not null default 'es' check (lang in ('es','en')),
  add column title_alt text check (title_alt is null or length(trim(title_alt)) between 5 and 100),
  add column description_alt text check (description_alt is null or length(trim(description_alt)) between 20 and 600);
alter table public.eh_shares
  add column lang text not null default 'es' check (lang in ('es','en')),
  add column title_alt text check (title_alt is null or length(trim(title_alt)) between 4 and 100),
  add column description_alt text check (description_alt is null or length(trim(description_alt)) between 10 and 500);

create or replace function public.eh_save_service(p_church uuid,p_service jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid:=eh_private.signed_in_user(); v_photo text := nullif(trim(coalesce(p_service->>'photoUrl','')),''); v_id uuid; v_published boolean:=coalesce((p_service->>'offering')::boolean,false);
 v_photos text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_service->'photos','[]'::jsonb))), '{}');
 v_langs text[] := case when jsonb_array_length(coalesce(p_service->'languages','[]'::jsonb)) = 0 then array['es'] else array(select distinct jsonb_array_elements_text(p_service->'languages')) end;
 v_lang text := case when p_service->>'lang' = 'en' then 'en' else 'es' end;
 v_title_alt text := nullif(trim(coalesce(p_service->>'titleAlt','')),'');
 v_desc_alt text := nullif(trim(coalesce(p_service->>'descriptionAlt','')),'');
begin
 if not eh_private.is_member(p_church,v_user) then raise exception 'Tu acceso debe estar aprobado para publicar.' using errcode='42501'; end if;
 if (v_title_alt is null) <> (v_desc_alt is null) then raise exception 'Completa el título y la descripción en el otro idioma, o déjalos vacíos.'; end if;
 insert into public.eh_profiles(church_id,user_id,name,phone,phone_is_whatsapp,whatsapp_number,photo_url)
 values(p_church,v_user,trim(p_service->>'name'),p_service->>'phone',coalesce((p_service->>'phoneIsWhatsApp')::boolean,false),nullif(p_service->>'whatsappNumber',''),v_photo)
 on conflict(church_id,user_id) do update set name=excluded.name,phone=excluded.phone,phone_is_whatsapp=excluded.phone_is_whatsapp,whatsapp_number=excluded.whatsapp_number,photo_url=excluded.photo_url,updated_at=now();
 insert into public.eh_services(church_id,user_id,name,category,title,description,zone,phone,phone_is_whatsapp,whatsapp_number,availability,published,contact_consent_at,photos,languages,photo_url,lang,title_alt,description_alt)
 values(p_church,v_user,trim(p_service->>'name'),trim(p_service->>'category'),trim(p_service->>'title'),trim(p_service->>'description'),trim(p_service->>'zone'),p_service->>'phone',coalesce((p_service->>'phoneIsWhatsApp')::boolean,false),nullif(p_service->>'whatsappNumber',''),coalesce(nullif(p_service->>'availability',''),'Consultar disponibilidad'),v_published,case when v_published then now() else null end,v_photos,v_langs,v_photo,v_lang,v_title_alt,v_desc_alt)
 on conflict(church_id,user_id) do update set name=excluded.name,category=excluded.category,title=excluded.title,description=excluded.description,zone=excluded.zone,phone=excluded.phone,phone_is_whatsapp=excluded.phone_is_whatsapp,whatsapp_number=excluded.whatsapp_number,availability=excluded.availability,published=excluded.published,contact_consent_at=excluded.contact_consent_at,photos=excluded.photos,languages=excluded.languages,photo_url=excluded.photo_url,lang=excluded.lang,title_alt=excluded.title_alt,description_alt=excluded.description_alt,updated_at=now()
 returning id into v_id;
 return v_id;
end $$;
revoke all on function public.eh_save_service(uuid,jsonb) from public, anon;
grant execute on function public.eh_save_service(uuid,jsonb) to authenticated;

create or replace function public.eh_save_share(p_church uuid, p_share jsonb) returns uuid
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
  v_lang text := case when p_share->>'lang' = 'en' then 'en' else 'es' end;
  v_title_alt text := nullif(trim(coalesce(p_share->>'titleAlt','')),'');
  v_desc_alt text := nullif(trim(coalesce(p_share->>'descriptionAlt','')),'');
  v_photo text;
  v_owner uuid;
begin
  if not eh_private.is_member(p_church, v_user) then raise exception 'Tu acceso debe estar aprobado para publicar.' using errcode='42501'; end if;
  if v_kind is null or v_kind not in ('help_offer','help_need','gift') then raise exception 'Tipo no válido.'; end if;
  if v_status not in ('open','done') then raise exception 'Estado no válido.'; end if;
  if v_phone is null or v_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Revisa el teléfono.'; end if;
  if v_wa is not null and v_wa !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Revisa el WhatsApp.'; end if;
  if (v_title_alt is null) <> (v_desc_alt is null) then raise exception 'Completa el título y la descripción en el otro idioma, o déjalos vacíos.'; end if;
  if cardinality(v_photos) > 3 then raise exception 'Máximo 3 fotos.'; end if;
  foreach v_photo in array v_photos loop
    if v_photo !~ ('^https://[^/]+/storage/v1/object/public/eh-service-photos/' || p_church::text || '/' || v_user::text || '/[0-9a-f-]+\.jpg$') then raise exception 'Foto no válida.'; end if;
  end loop;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || 'share', 0));
  if v_id is null then
    if (select count(*) from public.eh_shares where user_id = v_user and created_at > now() - interval '1 day') >= 10 then raise exception 'Hoy ya publicaste mucho. Inténtalo mañana.' using errcode='P0001'; end if;
    if (select count(*) from public.eh_shares where user_id = v_user and status = 'open' and not hidden) >= 8 then raise exception 'Ya tienes 8 publicaciones abiertas. Marca alguna como lista o elimínala.' using errcode='P0001'; end if;
    insert into public.eh_shares(church_id,user_id,kind,name,title,description,zone,phone,phone_is_whatsapp,whatsapp_number,photos,status,lang,title_alt,description_alt)
    values(p_church,v_user,v_kind,trim(p_share->>'name'),trim(p_share->>'title'),trim(p_share->>'description'),trim(p_share->>'zone'),v_phone,v_is_wa,case when v_is_wa then null else v_wa end,v_photos,v_status,v_lang,v_title_alt,v_desc_alt)
    returning id into v_id;
  else
    select user_id into v_owner from public.eh_shares where id = v_id and church_id = p_church for update;
    if v_owner is null or v_owner <> v_user then raise exception 'No tienes permiso.' using errcode='42501'; end if;
    update public.eh_shares set kind=v_kind, name=trim(p_share->>'name'), title=trim(p_share->>'title'), description=trim(p_share->>'description'), zone=trim(p_share->>'zone'), phone=v_phone, phone_is_whatsapp=v_is_wa, whatsapp_number=case when v_is_wa then null else v_wa end, photos=v_photos, status=v_status, lang=v_lang, title_alt=v_title_alt, description_alt=v_desc_alt, updated_at=now(),
      expires_at = case when v_status = 'open' then greatest(expires_at, now() + interval '30 days') else expires_at end
    where id = v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.eh_save_share(uuid,jsonb) from public, anon;
grant execute on function public.eh_save_share(uuid,jsonb) to authenticated;
