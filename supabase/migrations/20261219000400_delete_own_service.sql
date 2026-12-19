-- "Eliminar mi servicio" guardaba el servicio con los campos vacíos y la base lo rechazaba (mínimos de texto).
-- Ahora se borra de verdad; la persona sigue con su acceso y su perfil.
create function public.eh_delete_my_service(p_church uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := eh_private.signed_in_user();
begin
 if not eh_private.is_member(p_church, v_user) then raise exception 'Tu acceso debe estar aprobado.' using errcode='42501'; end if;
 delete from public.eh_services where church_id = p_church and user_id = v_user;
end $$;
revoke all on function public.eh_delete_my_service(uuid) from public, anon;
grant execute on function public.eh_delete_my_service(uuid) to authenticated;
