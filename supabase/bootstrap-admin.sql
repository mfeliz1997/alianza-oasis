-- Run once in the Supabase SQL editor after this person has verified their email.
-- Replace the value below. Never run this file as a browser RPC.
do $$
declare
  v_email text := 'REPLACE_WITH_VERIFIED_ADMIN_EMAIL';
  v_user uuid;
begin
  select id into v_user from auth.users where lower(email)=lower(v_email) and email_confirmed_at is not null;
  if v_user is null then raise exception 'El correo debe existir en Auth y estar verificado antes de asignar administración.'; end if;
  insert into public.eh_members(church_id,user_id,status,role,reviewed_at)
  values('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',v_user,'approved','admin',now())
  on conflict(church_id,user_id) do update set status='approved',role='admin',reviewed_at=now();
  insert into eh_private.audit_log(church_id,actor_id,target_id,action)
  values('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',v_user,v_user,'administrator_bootstrapped');
end $$;
