-- El formulario de Contacto ahora tiene un motivo (pregunta, oración, soy nuevo, necesito ayuda)
-- y, si la persona quiere, teléfono y datos de su visita.
alter table public.eh_contact_messages
  add column topic text not null default 'question' check (topic in ('question','prayer','new','help')),
  add column phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  add column visit_date date,
  add column party_size int check (party_size is null or party_size between 1 and 30),
  add column kids int check (kids is null or kids between 0 and 20),
  add column lang text check (lang is null or lang in ('es','en'));
create index eh_contact_topic on public.eh_contact_messages(church_id, topic, created_at desc);

drop function public.eh_submit_contact(uuid,text,text,text);
create function public.eh_submit_contact(
  p_church uuid, p_name text, p_email text, p_message text,
  p_topic text default 'question', p_phone text default null, p_visit_date date default null,
  p_party int default null, p_kids int default null, p_lang text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare v_phone text := nullif(trim(coalesce(p_phone,'')),'');
begin
  if not exists(select 1 from public.eh_churches where id = p_church) then return 'invalid'; end if;
  if length(trim(coalesce(p_name,''))) not between 2 and 80
     or length(coalesce(p_email,'')) > 254 or coalesce(p_email,'') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or length(trim(coalesce(p_message,''))) not between 3 and 3000
     or coalesce(p_topic,'') not in ('question','prayer','new','help')
     or (v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$')
     or (p_visit_date is not null and (p_visit_date < current_date - 1 or p_visit_date > current_date + 366))
     or (p_party is not null and p_party not between 1 and 30)
     or (p_kids is not null and p_kids not between 0 and 20)
     or (p_lang is not null and p_lang not in ('es','en')) then return 'invalid'; end if;
  -- Freno contra spam: máximo 40 mensajes por hora en total y 5 por correo.
  if (select count(*) from public.eh_contact_messages where created_at > now() - interval '1 hour') >= 40
     or (select count(*) from public.eh_contact_messages where lower(email) = lower(p_email) and created_at > now() - interval '1 hour') >= 5 then return 'busy'; end if;
  insert into public.eh_contact_messages(church_id,name,email,message,topic,phone,visit_date,party_size,kids,lang)
  values(p_church, trim(p_name), trim(p_email), trim(p_message), p_topic, v_phone, p_visit_date, p_party, p_kids, p_lang);
  return 'ok';
end $$;
revoke all on function public.eh_submit_contact(uuid,text,text,text,text,text,date,int,int,text) from public, anon, authenticated;
grant execute on function public.eh_submit_contact(uuid,text,text,text,text,text,date,int,int,text) to anon, authenticated;
