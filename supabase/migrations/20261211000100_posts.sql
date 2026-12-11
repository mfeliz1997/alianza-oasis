-- Anuncios y eventos con fotos, visibilidad y RSVP.
create table public.eh_posts (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.eh_churches(id),
  kind text not null check (kind in ('announcement','event')),
  slug text not null unique default lower(encode(extensions.gen_random_bytes(6),'hex')),
  title text not null check (length(trim(title)) between 3 and 120),
  description text not null check (length(trim(description)) between 1 and 2000),
  photos text[] not null default '{}' check (cardinality(photos) <= 10),
  starts_at timestamptz,
  location text check (location is null or length(location) <= 160),
  -- public: lo ve todo el mundo en el inicio · members: solo quien está en Entre Hermanos · link: solo quien tiene el enlace
  visibility text not null default 'public' check (visibility in ('public','members','link')),
  rsvp_enabled boolean not null default false,
  capacity int check (capacity is null or capacity between 1 and 5000),
  published boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'announcement' or starts_at is not null)
);
create index eh_posts_listing on public.eh_posts(church_id, starts_at) where published;
create table public.eh_rsvps (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.eh_posts(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 80),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  guests int not null default 1 check (guests between 1 and 10),
  created_at timestamptz not null default now(),
  unique (post_id, phone)
);
alter table public.eh_posts enable row level security;
alter table public.eh_rsvps enable row level security;

create policy post_read_public on public.eh_posts for select to anon, authenticated using (published and visibility = 'public');
create policy post_read_members on public.eh_posts for select to authenticated using (published and visibility = 'members' and eh_private.is_member(church_id));
create policy post_read_staff on public.eh_posts for select to authenticated using (eh_private.can_view_admin(church_id));
create policy rsvp_read_staff on public.eh_rsvps for select to authenticated
  using (exists(select 1 from public.eh_posts p where p.id = post_id and eh_private.can_view_admin(p.church_id)));
revoke all on public.eh_posts, public.eh_rsvps from anon, authenticated;
grant select on public.eh_posts to anon, authenticated;
grant select on public.eh_rsvps to authenticated;

-- Crear o editar (administrador o editor).
create function public.eh_save_post(p_church uuid, p_post jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := eh_private.verified_user();
  v_id uuid := nullif(p_post->>'id','')::uuid;
  v_photos text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_post->'photos','[]'::jsonb))), '{}');
begin
  if not eh_private.can_edit(p_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  if v_id is null then
    insert into public.eh_posts(church_id,kind,title,description,photos,starts_at,location,visibility,rsvp_enabled,capacity,published,created_by)
    values(p_church, p_post->>'kind', trim(p_post->>'title'), trim(p_post->>'description'), v_photos, nullif(p_post->>'starts_at','')::timestamptz, nullif(trim(coalesce(p_post->>'location','')),''), coalesce(p_post->>'visibility','public'), coalesce((p_post->>'rsvp_enabled')::boolean,false), nullif(p_post->>'capacity','')::int, coalesce((p_post->>'published')::boolean,true), v_user)
    returning id into v_id;
  else
    update public.eh_posts set kind=p_post->>'kind', title=trim(p_post->>'title'), description=trim(p_post->>'description'), photos=v_photos, starts_at=nullif(p_post->>'starts_at','')::timestamptz, location=nullif(trim(coalesce(p_post->>'location','')),''), visibility=coalesce(p_post->>'visibility','public'), rsvp_enabled=coalesce((p_post->>'rsvp_enabled')::boolean,false), capacity=nullif(p_post->>'capacity','')::int, published=coalesce((p_post->>'published')::boolean,true), updated_at=now()
    where id=v_id and church_id=p_church;
    if not found then raise exception 'No se encontró la publicación.'; end if;
  end if;
  insert into eh_private.audit_log(church_id,actor_id,action) values(p_church,v_user,'post_saved');
  return v_id;
end $$;
create function public.eh_delete_post(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := eh_private.verified_user(); v_church uuid;
begin
  select church_id into v_church from public.eh_posts where id = p_id;
  if v_church is null or not eh_private.can_edit(v_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  delete from public.eh_posts where id = p_id;
  insert into eh_private.audit_log(church_id,actor_id,action) values(v_church,v_user,'post_deleted');
end $$;

-- Ver una publicación por su enlace (sirve también para las "solo con enlace").
create function public.eh_get_post(p_slug text)
 returns table(id uuid, kind text, slug text, title text, description text, photos text[], starts_at timestamptz, location text, visibility text, rsvp_enabled boolean, capacity int, seats_taken int)
language sql stable security definer set search_path = '' as $$
  select p.id,p.kind,p.slug,p.title,p.description,p.photos,p.starts_at,p.location,p.visibility,p.rsvp_enabled,p.capacity,
         coalesce((select sum(r.guests)::int from public.eh_rsvps r where r.post_id=p.id),0)
  from public.eh_posts p
  where p.slug = p_slug and p.published
    and (p.visibility in ('public','link') or (p.visibility='members' and eh_private.is_member(p.church_id)))
$$;

-- Confirmar asistencia: abierto a todos los que puedan ver la publicación.
create function public.eh_rsvp(p_slug text, p_name text, p_phone text, p_guests int default 1) returns text
language plpgsql security definer set search_path = '' as $$
declare v_post public.eh_posts%rowtype; v_taken int; v_existing int;
begin
  select * into v_post from public.eh_posts where slug = p_slug and published for update;
  if v_post.id is null or not v_post.rsvp_enabled then return 'closed'; end if;
  if v_post.visibility = 'members' and not eh_private.is_member(v_post.church_id) then return 'closed'; end if;
  if v_post.starts_at is not null and v_post.starts_at < now() - interval '3 hours' then return 'closed'; end if;
  if length(trim(coalesce(p_name,''))) not between 2 and 80 or coalesce(p_phone,'') !~ '^\+[1-9][0-9]{7,14}$' or coalesce(p_guests,0) not between 1 and 10 then return 'invalid'; end if;
  if (select count(*) from public.eh_rsvps where post_id = v_post.id and created_at > now() - interval '1 minute') > 30 then return 'busy'; end if;
  select coalesce(sum(guests),0) into v_taken from public.eh_rsvps where post_id = v_post.id;
  select guests into v_existing from public.eh_rsvps where post_id = v_post.id and phone = p_phone;
  if v_post.capacity is not null and v_taken - coalesce(v_existing,0) + p_guests > v_post.capacity then return 'full'; end if;
  insert into public.eh_rsvps(post_id,name,phone,guests) values(v_post.id,trim(p_name),p_phone,p_guests)
  on conflict (post_id,phone) do update set name=excluded.name, guests=excluded.guests;
  return 'ok';
end $$;

revoke all on function public.eh_save_post(uuid,jsonb), public.eh_delete_post(uuid), public.eh_get_post(text), public.eh_rsvp(text,text,text,int) from public, anon, authenticated;
grant execute on function public.eh_save_post(uuid,jsonb), public.eh_delete_post(uuid) to authenticated;
grant execute on function public.eh_get_post(text), public.eh_rsvp(text,text,text,int) to anon, authenticated;

-- Fotos de eventos: lectura pública por enlace; suben administradores y editores.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('eh-events','eh-events',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy eh_events_insert on storage.objects for insert to authenticated
 with check (bucket_id='eh-events' and exists(select 1 from public.eh_members where user_id=(select auth.uid()) and role in ('admin','editor') and status='approved'));
create policy eh_events_delete on storage.objects for delete to authenticated
 using (bucket_id='eh-events' and exists(select 1 from public.eh_members where user_id=(select auth.uid()) and role in ('admin','editor') and status='approved'));
