-- Notificaciones push (navegador): suscripciones anónimas + registro de avisos enviados.
create table public.eh_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.eh_churches(id),
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 800),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  locale text not null default 'es' check (locale in ('es','en')),
  created_at timestamptz not null default now()
);
-- Evita enviar dos veces el mismo aviso (p. ej. el recordatorio de un servicio el mismo día).
create table public.eh_push_log (
  kind text not null,
  ref text not null,
  sent_at timestamptz not null default now(),
  primary key (kind, ref)
);
alter table public.eh_push_subscriptions enable row level security;
alter table public.eh_push_log enable row level security;
revoke all on public.eh_push_subscriptions, public.eh_push_log from anon, authenticated;

create function public.eh_push_subscribe(p_church uuid, p_endpoint text, p_p256dh text, p_auth text, p_locale text default 'es') returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.eh_churches where id = p_church) then return 'invalid'; end if;
  if coalesce(p_endpoint,'') !~ '^https://' or length(p_endpoint) > 800 or length(coalesce(p_p256dh,'')) not between 20 and 200 or length(coalesce(p_auth,'')) not between 8 and 100 then return 'invalid'; end if;
  if (select count(*) from public.eh_push_subscriptions where created_at > now() - interval '1 minute') > 60 then return 'busy'; end if;
  insert into public.eh_push_subscriptions(church_id,endpoint,p256dh,auth,locale)
  values(p_church,p_endpoint,p_p256dh,p_auth,case when p_locale = 'en' then 'en' else 'es' end)
  on conflict (endpoint) do update set p256dh=excluded.p256dh, auth=excluded.auth, locale=excluded.locale;
  return 'ok';
end $$;
create function public.eh_push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.eh_push_subscriptions where endpoint = p_endpoint;
$$;
revoke all on function public.eh_push_subscribe(uuid,text,text,text,text), public.eh_push_unsubscribe(text) from public, anon, authenticated;
grant execute on function public.eh_push_subscribe(uuid,text,text,text,text), public.eh_push_unsubscribe(text) to anon, authenticated;
