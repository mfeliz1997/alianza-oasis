-- Auth email is varchar(255) in Supabase; match the RPC text result explicitly.
create or replace function public.eh_claim_notifications(p_actor uuid) returns table(id uuid,lease_token uuid,kind text,church_name text,member_name text,member_email text,member_phone text)
language plpgsql security definer set search_path = '' as $$
begin
 return query with picked as (
 select n.id from eh_private.notification_outbox n
 where n.sent_at is null and n.attempts<5 and (n.leased_until is null or n.leased_until<now())
 and (n.user_id=p_actor or eh_private.is_admin(n.church_id,p_actor))
 order by n.created_at for update skip locked limit 5
 ), leased as (
 update eh_private.notification_outbox n set lease_token=gen_random_uuid(),leased_until=now()+interval '2 minutes',attempts=n.attempts+1
 from picked where n.id=picked.id returning n.*
 ) select l.id,l.lease_token,l.kind,c.name,p.name,u.email::text,p.phone from leased l
 join public.eh_churches c on c.id=l.church_id
 join public.eh_profiles p on p.church_id=l.church_id and p.user_id=l.user_id
 join auth.users u on u.id=l.user_id;
end $$;
