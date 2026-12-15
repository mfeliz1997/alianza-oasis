-- Las publicaciones de Voluntarios y Donar duran 30 días desde que se crean. Después se quitan para todos y se borran.
alter table public.eh_shares alter column expires_at set default now() + interval '30 days';
update public.eh_shares set expires_at = created_at + interval '30 days';

-- Ya nadie las ve después de vencer (ni su dueño ni el equipo).
drop policy shares_read on public.eh_shares;
create policy shares_read on public.eh_shares for select to authenticated using (
  expires_at > now() and (
    (status = 'open' and not hidden and eh_private.is_member(church_id) and eh_private.is_member(church_id, user_id))
    or user_id = (select auth.uid())
    or eh_private.can_view_admin(church_id)
  )
);

-- Editar o marcar como lista no alarga el plazo.
create function eh_private.keep_share_expiry() returns trigger
language plpgsql set search_path = '' as $$
begin new.expires_at := old.expires_at; return new; end $$;
create trigger eh_shares_keep_expiry before update on public.eh_shares for each row execute function eh_private.keep_share_expiry();

-- Limpieza: al publicar, se borran las vencidas hace más de un día.
create function eh_private.purge_expired_shares() returns trigger
language plpgsql security definer set search_path = '' as $$
begin delete from public.eh_shares where expires_at < now() - interval '1 day'; return null; end $$;
revoke all on function eh_private.purge_expired_shares(), eh_private.keep_share_expiry() from public;
create trigger eh_shares_purge after insert on public.eh_shares for each statement execute function eh_private.purge_expired_shares();
