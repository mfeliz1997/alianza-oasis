-- Si un servicio no tiene foto propia, usa la foto de la persona en Miembros (su perfil).
create function eh_private.service_photo_fallback() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.photo_url is null or trim(new.photo_url) = '' then
    select p.photo_url into new.photo_url from public.eh_profiles p where p.church_id = new.church_id and p.user_id = new.user_id;
  end if;
  return new;
end $$;
revoke all on function eh_private.service_photo_fallback() from public;
create trigger eh_services_photo_fallback before insert or update of photo_url on public.eh_services for each row execute function eh_private.service_photo_fallback();

-- Cuando cambia la foto del perfil, los servicios que usaban la anterior (o ninguna) se ponen al día.
create function eh_private.profile_photo_to_services() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.eh_services s set photo_url = new.photo_url
  where s.church_id = new.church_id and s.user_id = new.user_id
    and (s.photo_url is null or s.photo_url = old.photo_url);
  return null;
end $$;
revoke all on function eh_private.profile_photo_to_services() from public;
create trigger eh_profiles_photo_sync after update of photo_url on public.eh_profiles for each row when (new.photo_url is distinct from old.photo_url) execute function eh_private.profile_photo_to_services();

-- Servicios que ya existen sin foto.
update public.eh_services s set photo_url = p.photo_url
from public.eh_profiles p
where p.church_id = s.church_id and p.user_id = s.user_id and s.photo_url is null and p.photo_url is not null;
