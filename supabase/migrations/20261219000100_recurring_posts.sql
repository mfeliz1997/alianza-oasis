-- Anuncios fijos que se repiten (cultos, reuniones). Nunca vencen; el día y el día anterior se resaltan en la página.
alter table public.eh_posts
  add column repeat_kind text not null default 'none' check (repeat_kind in ('none','weekly','last_of_month')),
  add column repeat_days smallint[] not null default '{}' check (repeat_days <@ array[0,1,2,3,4,5,6]::smallint[]),
  add column repeat_time text check (repeat_time is null or repeat_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column remind text not null default 'both' check (remind in ('both','day','before','none')),
  add constraint eh_posts_repeat_days check (repeat_kind = 'none' or cardinality(repeat_days) >= 1);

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
  v_rkind text := coalesce(nullif(p_post->>'repeat_kind',''), 'none');
  v_rdays smallint[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_post->'repeat_days','[]'::jsonb))::smallint), '{}');
  v_rtime text := nullif(p_post->>'repeat_time','');
  v_remind text := coalesce(nullif(p_post->>'remind',''), 'both');
begin
  if not eh_private.can_edit(p_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  if v_rkind <> 'none' then v_starts_en := null; end if;
  if v_id is null then
    insert into public.eh_posts(church_id,kind,title,description,photos,starts_at,location,visibility,rsvp_enabled,capacity,max_per_person,published,created_by,title_en,description_en,photos_en,starts_at_en,location_en,repeat_kind,repeat_days,repeat_time,remind)
    values(p_church, p_post->>'kind', trim(p_post->>'title'), trim(p_post->>'description'), v_photos, case when v_rkind <> 'none' then null else nullif(p_post->>'starts_at','')::timestamptz end, nullif(trim(coalesce(p_post->>'location','')),''), coalesce(p_post->>'visibility','public'), v_rkind = 'none' and coalesce((p_post->>'rsvp_enabled')::boolean,false), nullif(p_post->>'capacity','')::int, v_max, coalesce((p_post->>'published')::boolean,true), v_user, v_title_en, v_desc_en, v_photos_en, v_starts_en, v_loc_en, v_rkind, v_rdays, v_rtime, v_remind)
    returning id into v_id;
  else
    update public.eh_posts set kind=p_post->>'kind', title=trim(p_post->>'title'), description=trim(p_post->>'description'), photos=v_photos, starts_at=case when v_rkind <> 'none' then null else nullif(p_post->>'starts_at','')::timestamptz end, location=nullif(trim(coalesce(p_post->>'location','')),''), visibility=coalesce(p_post->>'visibility','public'), rsvp_enabled=v_rkind = 'none' and coalesce((p_post->>'rsvp_enabled')::boolean,false), capacity=nullif(p_post->>'capacity','')::int, max_per_person=v_max, published=coalesce((p_post->>'published')::boolean,true), title_en=v_title_en, description_en=v_desc_en, photos_en=v_photos_en, starts_at_en=v_starts_en, location_en=v_loc_en, repeat_kind=v_rkind, repeat_days=v_rdays, repeat_time=v_rtime, remind=v_remind, updated_at=now()
    where id=v_id and church_id=p_church;
    if not found then raise exception 'No se encontró la publicación.'; end if;
  end if;
  insert into eh_private.audit_log(church_id,actor_id,action) values(p_church,v_user,'post_saved');
  return v_id;
end $$;

drop function public.eh_get_post(text);
create function public.eh_get_post(p_slug text)
 returns table(id uuid, kind text, slug text, title text, description text, photos text[], starts_at timestamptz, location text, visibility text, rsvp_enabled boolean, capacity int, seats_taken int, max_per_person int, title_en text, description_en text, photos_en text[], starts_at_en timestamptz, location_en text, repeat_kind text, repeat_days smallint[], repeat_time text, remind text)
language sql stable security definer set search_path = '' as $$
  select p.id,p.kind,p.slug,p.title,p.description,p.photos,p.starts_at,p.location,p.visibility,p.rsvp_enabled,p.capacity,
         coalesce((select sum(r.guests)::int from public.eh_rsvps r where r.post_id=p.id),0), p.max_per_person,
         p.title_en,p.description_en,p.photos_en,p.starts_at_en,p.location_en,p.repeat_kind,p.repeat_days,p.repeat_time,p.remind
  from public.eh_posts p
  where p.slug = p_slug and p.published
    and (p.visibility in ('public','link') or (p.visibility='members' and eh_private.is_member(p.church_id)))
$$;
revoke all on function public.eh_get_post(text) from public, anon, authenticated;
grant execute on function public.eh_get_post(text) to anon, authenticated;

-- ---------- Anuncios fijos de la iglesia (se pueden editar o borrar desde /admin) ----------
-- Días: 0 = domingo … 6 = sábado. Las imágenes viven en /images/recurring.
insert into public.eh_posts(church_id,kind,title,description,photos,location,visibility,published,title_en,description_en,photos_en,repeat_kind,repeat_days,repeat_time,remind)
select c.id,'announcement',v.title,v.descr,array[v.img],v.loc,'public',true,v.title_en,v.descr_en,case when v.title_en is null then '{}' else array[v.img] end,v.rk,v.rd,v.rt,'both'
from public.eh_churches c, (values
  ('Servicio de Jóvenes','Oasis Youth: servicio de jóvenes todos los viernes de 6 a 8 PM.','Youth Service','Oasis Youth service every Friday, 6–8 PM.','/images/recurring/youth-service.jpg','141 Audubon Avenue, New York, NY 10032','weekly','{5}'::smallint[],'18:00'),
  ('Viernes: Estudio Bíblico y Young Adult Service','Cada viernes a las 8:00 PM: Estudio Bíblico y Young Adult Service.','Fridays: Bible Study and Young Adult Service','Every Friday at 8:00 PM: Bible Study and Young Adult Service.','/images/recurring/viernes.jpg','141 Audubon Avenue, New York, NY 10032','weekly','{5}'::smallint[],'20:00'),
  ('Madrugadores de Cristo','Oración por teléfono martes, jueves y viernes a las 5:15 a.m. Llama al (605) 313-5086 y marca el código 736386#.',null,null,'/images/recurring/madrugadores.jpg',null,'weekly','{2,4,5}'::smallint[],'05:15'),
  ('Centinelas del Rey','Oración por teléfono de lunes a jueves a las 9:00 p.m. Llama al (605) 313-5086 y marca el código 736386#.',null,null,'/images/recurring/centinelas.jpg',null,'weekly','{1,2,3,4}'::smallint[],'21:00'),
  ('Oración Matutina','Cada domingo a las 9:00 AM en el sótano (Basement).','Morning Prayer','Every Sunday at 9:00 AM in the Basement.','/images/recurring/oracion-matutina.jpg','141 Audubon Avenue, New York, NY 10032','weekly','{0}'::smallint[],'09:00'),
  ('Servicio de Damas y Caballeros','El último viernes de cada mes a las 8:00 PM.',null,null,'/images/recurring/damas-caballeros.jpg','141 Audubon Avenue, New York, NY 10032','last_of_month','{5}'::smallint[],'20:00'),
  ('Grupo de Oración','Todos los jueves a las 11:00 AM en el templo.',null,null,'/images/recurring/grupo-oracion.jpg','141 Audubon Avenue, New York, NY 10032','weekly','{4}'::smallint[],'11:00')
) as v(title,descr,title_en,descr_en,img,loc,rk,rd,rt)
where c.id = 'e4f4d77c-21c5-4ea7-87e3-6e1267905d01';
