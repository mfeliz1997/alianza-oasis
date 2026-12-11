-- Cada miembro puede poner su propia foto (se guarda en su perfil y en su servicio).
create or replace function public.eh_save_service(p_church uuid,p_service jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid:=eh_private.signed_in_user(); v_photo text := nullif(trim(coalesce(p_service->>'photoUrl','')),''); v_id uuid; v_published boolean:=coalesce((p_service->>'offering')::boolean,false);
 v_photos text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_service->'photos','[]'::jsonb))), '{}');
 v_langs text[] := case when jsonb_array_length(coalesce(p_service->'languages','[]'::jsonb)) = 0 then array['es'] else array(select distinct jsonb_array_elements_text(p_service->'languages')) end;
begin
 if not eh_private.is_member(p_church,v_user) then raise exception 'Tu acceso debe estar aprobado para publicar.' using errcode='42501'; end if;
 insert into public.eh_profiles(church_id,user_id,name,phone,phone_is_whatsapp,whatsapp_number,photo_url)
 values(p_church,v_user,trim(p_service->>'name'),p_service->>'phone',coalesce((p_service->>'phoneIsWhatsApp')::boolean,false),nullif(p_service->>'whatsappNumber',''),v_photo)
 on conflict(church_id,user_id) do update set name=excluded.name,phone=excluded.phone,phone_is_whatsapp=excluded.phone_is_whatsapp,whatsapp_number=excluded.whatsapp_number,photo_url=excluded.photo_url,updated_at=now();
 insert into public.eh_services(church_id,user_id,name,category,title,description,zone,phone,phone_is_whatsapp,whatsapp_number,availability,published,contact_consent_at,photos,languages,photo_url)
 values(p_church,v_user,trim(p_service->>'name'),trim(p_service->>'category'),trim(p_service->>'title'),trim(p_service->>'description'),trim(p_service->>'zone'),p_service->>'phone',coalesce((p_service->>'phoneIsWhatsApp')::boolean,false),nullif(p_service->>'whatsappNumber',''),coalesce(nullif(p_service->>'availability',''),'Consultar disponibilidad'),v_published,case when v_published then now() else null end,v_photos,v_langs,v_photo)
 on conflict(church_id,user_id) do update set name=excluded.name,category=excluded.category,title=excluded.title,description=excluded.description,zone=excluded.zone,phone=excluded.phone,phone_is_whatsapp=excluded.phone_is_whatsapp,whatsapp_number=excluded.whatsapp_number,availability=excluded.availability,published=excluded.published,contact_consent_at=excluded.contact_consent_at,photos=excluded.photos,languages=excluded.languages,photo_url=excluded.photo_url,updated_at=now()
 returning id into v_id;
 return v_id;
end $$;
