-- Mensajes del formulario de contacto del sitio.
create table public.eh_contact_messages (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.eh_churches(id),
  name text not null check (length(trim(name)) between 2 and 80),
  email text not null check (length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  message text not null check (length(trim(message)) between 3 and 3000),
  handled boolean not null default false,
  created_at timestamptz not null default now()
);
create index eh_contact_messages_list on public.eh_contact_messages(church_id, created_at desc);
alter table public.eh_contact_messages enable row level security;
create policy contact_read_staff on public.eh_contact_messages for select to authenticated using (eh_private.can_view_admin(church_id));
revoke all on public.eh_contact_messages from anon, authenticated;
grant select on public.eh_contact_messages to authenticated;

create function public.eh_submit_contact(p_church uuid, p_name text, p_email text, p_message text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.eh_churches where id = p_church) then return 'invalid'; end if;
  if length(trim(coalesce(p_name,''))) not between 2 and 80
     or length(coalesce(p_email,'')) > 254 or coalesce(p_email,'') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or length(trim(coalesce(p_message,''))) not between 3 and 3000 then return 'invalid'; end if;
  -- Freno contra spam: máximo 40 mensajes por hora en total y 5 por correo.
  if (select count(*) from public.eh_contact_messages where created_at > now() - interval '1 hour') >= 40
     or (select count(*) from public.eh_contact_messages where lower(email) = lower(p_email) and created_at > now() - interval '1 hour') >= 5 then return 'busy'; end if;
  insert into public.eh_contact_messages(church_id,name,email,message) values(p_church, trim(p_name), trim(p_email), trim(p_message));
  return 'ok';
end $$;

create function public.eh_mark_message(p_id uuid, p_handled boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := eh_private.verified_user(); v_church uuid;
begin
  select church_id into v_church from public.eh_contact_messages where id = p_id;
  if v_church is null or not eh_private.can_edit(v_church, v_user) then raise exception 'No tienes permiso.' using errcode='42501'; end if;
  update public.eh_contact_messages set handled = p_handled where id = p_id;
end $$;

revoke all on function public.eh_submit_contact(uuid,text,text,text), public.eh_mark_message(uuid,boolean) from public, anon, authenticated;
grant execute on function public.eh_submit_contact(uuid,text,text,text) to anon, authenticated;
grant execute on function public.eh_mark_message(uuid,boolean) to authenticated;
