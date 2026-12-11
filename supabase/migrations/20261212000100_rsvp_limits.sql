-- Límite de personas por inscripción y una sola inscripción por teléfono.
alter table public.eh_posts add column max_per_person int not null default 10 check (max_per_person between 1 and 10);

create or replace function public.eh_save_post(p_church uuid, p_post jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := eh_private.verified_user();
  v_id uuid := nullif(p_post->>'id','')::uuid;
  v_photos text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_post->'photos','[]'::jsonb))), '{}');
  v_max int := coalesce(nullif(p_post->>'max_per_person','')::int, 10);
begin
  if not eh_private.can_edit(p_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  if v_id is null then
    insert into public.eh_posts(church_id,kind,title,description,photos,starts_at,location,visibility,rsvp_enabled,capacity,max_per_person,published,created_by)
    values(p_church, p_post->>'kind', trim(p_post->>'title'), trim(p_post->>'description'), v_photos, nullif(p_post->>'starts_at','')::timestamptz, nullif(trim(coalesce(p_post->>'location','')),''), coalesce(p_post->>'visibility','public'), coalesce((p_post->>'rsvp_enabled')::boolean,false), nullif(p_post->>'capacity','')::int, v_max, coalesce((p_post->>'published')::boolean,true), v_user)
    returning id into v_id;
  else
    update public.eh_posts set kind=p_post->>'kind', title=trim(p_post->>'title'), description=trim(p_post->>'description'), photos=v_photos, starts_at=nullif(p_post->>'starts_at','')::timestamptz, location=nullif(trim(coalesce(p_post->>'location','')),''), visibility=coalesce(p_post->>'visibility','public'), rsvp_enabled=coalesce((p_post->>'rsvp_enabled')::boolean,false), capacity=nullif(p_post->>'capacity','')::int, max_per_person=v_max, published=coalesce((p_post->>'published')::boolean,true), updated_at=now()
    where id=v_id and church_id=p_church;
    if not found then raise exception 'No se encontró la publicación.'; end if;
  end if;
  insert into eh_private.audit_log(church_id,actor_id,action) values(p_church,v_user,'post_saved');
  return v_id;
end $$;

drop function public.eh_get_post(text);
create function public.eh_get_post(p_slug text)
 returns table(id uuid, kind text, slug text, title text, description text, photos text[], starts_at timestamptz, location text, visibility text, rsvp_enabled boolean, capacity int, seats_taken int, max_per_person int)
language sql stable security definer set search_path = '' as $$
  select p.id,p.kind,p.slug,p.title,p.description,p.photos,p.starts_at,p.location,p.visibility,p.rsvp_enabled,p.capacity,
         coalesce((select sum(r.guests)::int from public.eh_rsvps r where r.post_id=p.id),0), p.max_per_person
  from public.eh_posts p
  where p.slug = p_slug and p.published
    and (p.visibility in ('public','link') or (p.visibility='members' and eh_private.is_member(p.church_id)))
$$;
revoke all on function public.eh_get_post(text) from public, anon, authenticated;
grant execute on function public.eh_get_post(text) to anon, authenticated;

-- Una sola inscripción por teléfono ('already'); no más de max_per_person ('too_many'); cupo total ('full').
create or replace function public.eh_rsvp(p_slug text, p_name text, p_phone text, p_guests int default 1) returns text
language plpgsql security definer set search_path = '' as $$
declare v_post public.eh_posts%rowtype; v_taken int;
begin
  select * into v_post from public.eh_posts where slug = p_slug and published for update;
  if v_post.id is null or not v_post.rsvp_enabled then return 'closed'; end if;
  if v_post.visibility = 'members' and not eh_private.is_member(v_post.church_id) then return 'closed'; end if;
  if v_post.starts_at is not null and v_post.starts_at < now() - interval '3 hours' then return 'closed'; end if;
  if length(trim(coalesce(p_name,''))) not between 2 and 80 or coalesce(p_phone,'') !~ '^\+[1-9][0-9]{7,14}$' or coalesce(p_guests,0) not between 1 and 10 then return 'invalid'; end if;
  if (select count(*) from public.eh_rsvps where post_id = v_post.id and created_at > now() - interval '1 minute') > 30 then return 'busy'; end if;
  if exists(select 1 from public.eh_rsvps where post_id = v_post.id and phone = p_phone) then return 'already'; end if;
  if p_guests > v_post.max_per_person then return 'too_many'; end if;
  select coalesce(sum(guests),0) into v_taken from public.eh_rsvps where post_id = v_post.id;
  if v_post.capacity is not null and v_taken + p_guests > v_post.capacity then return 'full'; end if;
  insert into public.eh_rsvps(post_id,name,phone,guests) values(v_post.id,trim(p_name),p_phone,p_guests);
  return 'ok';
end $$;
