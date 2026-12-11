-- Fotos del servicio (hasta 6), idiomas que habla (es/en/ambos) y borrado de servicios/personas por el administrador.
alter table public.eh_services add column photos text[] not null default '{}' check (cardinality(photos) <= 6);
alter table public.eh_services add column languages text[] not null default '{es}' check (languages <@ array['es','en'] and cardinality(languages) between 1 and 2);

-- Bucket: cada miembro sube a su carpeta {iglesia}/{su id}/…; administradores y editores a cualquiera.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('eh-service-photos','eh-service-photos',true,3145728,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy eh_service_photos_insert on storage.objects for insert to authenticated
 with check (bucket_id='eh-service-photos' and (
   (split_part(name,'/',2) = (select auth.uid())::text and exists(select 1 from public.eh_members where user_id=(select auth.uid()) and status='approved'))
   or exists(select 1 from public.eh_members where user_id=(select auth.uid()) and role in ('admin','editor') and status='approved')));
create policy eh_service_photos_delete on storage.objects for delete to authenticated
 using (bucket_id='eh-service-photos' and (
   split_part(name,'/',2) = (select auth.uid())::text
   or exists(select 1 from public.eh_members where user_id=(select auth.uid()) and role in ('admin','editor') and status='approved')));

create or replace function public.eh_save_service(p_church uuid,p_service jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid:=eh_private.signed_in_user(); v_id uuid; v_published boolean:=coalesce((p_service->>'offering')::boolean,false);
 v_photos text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_service->'photos','[]'::jsonb))), '{}');
 v_langs text[] := case when jsonb_array_length(coalesce(p_service->'languages','[]'::jsonb)) = 0 then array['es'] else array(select distinct jsonb_array_elements_text(p_service->'languages')) end;
begin
 if not eh_private.is_member(p_church,v_user) then raise exception 'Tu acceso debe estar aprobado para publicar.' using errcode='42501'; end if;
 insert into public.eh_profiles(church_id,user_id,name,phone,phone_is_whatsapp,whatsapp_number)
 values(p_church,v_user,trim(p_service->>'name'),p_service->>'phone',coalesce((p_service->>'phoneIsWhatsApp')::boolean,false),nullif(p_service->>'whatsappNumber',''))
 on conflict(church_id,user_id) do update set name=excluded.name,phone=excluded.phone,phone_is_whatsapp=excluded.phone_is_whatsapp,whatsapp_number=excluded.whatsapp_number,updated_at=now();
 insert into public.eh_services(church_id,user_id,name,category,title,description,zone,phone,phone_is_whatsapp,whatsapp_number,availability,published,contact_consent_at,photos,languages)
 values(p_church,v_user,trim(p_service->>'name'),trim(p_service->>'category'),trim(p_service->>'title'),trim(p_service->>'description'),trim(p_service->>'zone'),p_service->>'phone',coalesce((p_service->>'phoneIsWhatsApp')::boolean,false),nullif(p_service->>'whatsappNumber',''),coalesce(nullif(p_service->>'availability',''),'Consultar disponibilidad'),v_published,case when v_published then now() else null end,v_photos,v_langs)
 on conflict(church_id,user_id) do update set name=excluded.name,category=excluded.category,title=excluded.title,description=excluded.description,zone=excluded.zone,phone=excluded.phone,phone_is_whatsapp=excluded.phone_is_whatsapp,whatsapp_number=excluded.whatsapp_number,availability=excluded.availability,published=excluded.published,contact_consent_at=excluded.contact_consent_at,photos=excluded.photos,languages=excluded.languages,updated_at=now()
 returning id into v_id;
 return v_id;
end $$;

create or replace function public.eh_admin_update_member(p_church uuid, p_user uuid, p_name text, p_phone text, p_photo text, p_service jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := eh_private.verified_user(); v_phone text := nullif(trim(coalesce(p_phone,'')),''); v_photo text := nullif(trim(coalesce(p_photo,'')),'');
 v_photos text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_service->'photos','[]'::jsonb))), '{}');
 v_langs text[] := case when jsonb_array_length(coalesce(p_service->'languages','[]'::jsonb)) = 0 then array['es'] else array(select distinct jsonb_array_elements_text(p_service->'languages')) end;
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
  insert into public.eh_services(church_id,user_id,name,category,title,description,zone,phone,phone_is_whatsapp,whatsapp_number,availability,published,contact_consent_at,photo_url,photos,languages)
  values(p_church,p_user,trim(p_name),trim(p_service->>'category'),trim(p_service->>'title'),trim(p_service->>'description'),trim(p_service->>'zone'),v_phone,coalesce((p_service->>'phoneIsWhatsApp')::boolean,true),nullif(p_service->>'whatsappNumber',''),coalesce(nullif(p_service->>'availability',''),'Consultar disponibilidad'),coalesce((p_service->>'offering')::boolean,false),case when coalesce((p_service->>'offering')::boolean,false) then now() else null end,v_photo,v_photos,v_langs)
  on conflict(church_id,user_id) do update set name=excluded.name,category=excluded.category,title=excluded.title,description=excluded.description,zone=excluded.zone,phone=excluded.phone,phone_is_whatsapp=excluded.phone_is_whatsapp,whatsapp_number=excluded.whatsapp_number,availability=excluded.availability,published=excluded.published,contact_consent_at=case when excluded.published then coalesce(public.eh_services.contact_consent_at, now()) else null end,photo_url=excluded.photo_url,photos=excluded.photos,languages=excluded.languages,updated_at=now();
 else
  update public.eh_services set name=trim(p_name), phone=coalesce(v_phone,phone), photo_url=v_photo, updated_at=now() where church_id=p_church and user_id=p_user;
 end if;
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_actor,p_user,'admin_updated_member');
end $$;

-- El administrador (o un editor, salvo sobre otros editores/administradores) puede quitar un servicio.
create function public.eh_admin_delete_service(p_church uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := eh_private.verified_user();
begin
 if not eh_private.can_edit(p_church, v_actor) then raise exception 'Acceso denegado.' using errcode='42501'; end if;
 if exists(select 1 from public.eh_members where church_id=p_church and user_id=p_user and role in ('admin','editor')) and not eh_private.is_admin(p_church, v_actor) then raise exception 'Solo un administrador puede hacerlo.' using errcode='42501'; end if;
 delete from public.eh_favorites where service_id in (select id from public.eh_services where church_id=p_church and user_id=p_user);
 delete from public.eh_services where church_id=p_church and user_id=p_user;
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_actor,p_user,'admin_deleted_service');
end $$;

-- Solo el administrador borra a una persona por completo (nunca a sí mismo).
create function public.eh_admin_delete_member(p_church uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := eh_private.verified_user();
begin
 if not eh_private.is_admin(p_church, v_actor) then raise exception 'Solo el administrador puede eliminar personas.' using errcode='42501'; end if;
 if p_user = v_actor then raise exception 'No puedes eliminarte a ti mismo.' using errcode='42501'; end if;
 if not exists(select 1 from public.eh_members where church_id=p_church and user_id=p_user) then raise exception 'Persona no encontrada.'; end if;
 delete from public.eh_favorites where user_id=p_user or service_id in (select id from public.eh_services where church_id=p_church and user_id=p_user);
 delete from public.eh_services where church_id=p_church and user_id=p_user;
 delete from public.eh_profiles where church_id=p_church and user_id=p_user;
 delete from public.eh_members where church_id=p_church and user_id=p_user;
 insert into eh_private.audit_log(church_id,actor_id,target_id,action) values(p_church,v_actor,p_user,'admin_deleted_member');
end $$;
revoke all on function public.eh_admin_delete_service(uuid,uuid), public.eh_admin_delete_member(uuid,uuid) from public, anon;
grant execute on function public.eh_admin_delete_service(uuid,uuid), public.eh_admin_delete_member(uuid,uuid) to authenticated;
