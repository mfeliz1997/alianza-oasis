-- Run only in the disposable local test database after bootstrap + migration.
begin;
create function public.eh_test_assert(ok boolean, label text) returns void language plpgsql as $$ begin if ok is not true then raise exception 'FAIL: %',label; end if; raise notice 'PASS: %',label; end $$;
create function public.eh_test_denied(statement text) returns boolean language plpgsql as $$ begin execute statement; return false; exception when insufficient_privilege or check_violation then return true; end $$;
grant execute on function public.eh_test_assert(boolean,text),public.eh_test_denied(text) to anon,authenticated;
insert into auth.users(id,email,email_confirmed_at) values
 ('11111111-1111-4111-8111-111111111111','admin@example.test',now()),
 ('22222222-2222-4222-8222-222222222222','member@example.test',now()),
 ('33333333-3333-4333-8333-333333333333','other@example.test',now()),
 ('44444444-4444-4444-8444-444444444444','outsider@example.test',now()),
 ('55555555-5555-4555-8555-555555555555','bound@example.test',now()),
 ('66666666-6666-4666-8666-666666666666','unverified@example.test',null);
insert into public.eh_members(church_id,user_id,status,role) values('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','11111111-1111-4111-8111-111111111111','approved','admin');
set local role anon;
select public.eh_test_assert(public.eh_test_denied('select * from public.eh_profiles'),'anonymous cannot read private profiles');
select public.eh_test_assert(public.eh_test_denied('select * from public.eh_members'),'anonymous cannot enumerate membership');
select public.eh_test_assert(public.eh_test_denied('select * from eh_private.notification_outbox'),'anonymous cannot read outbox');
select public.eh_test_assert(public.eh_test_denied('select public.eh_claim_notifications(''22222222-2222-4222-8222-222222222222'')'),'anonymous cannot claim emails');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
select public.eh_test_assert(public.eh_test_denied('select public.eh_request_membership(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''Unverified'',''+19145550123'')'),'unverified email cannot request membership');
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select public.eh_test_assert(public.eh_request_membership('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','Member One','+19145550123')='pending','verified newcomer becomes pending');
select public.eh_test_assert(public.eh_test_denied('update public.eh_members set role=''admin'',status=''approved'''),'member cannot approve themselves or become admin');
select public.eh_test_assert(public.eh_test_denied('select public.eh_create_invitation(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'')'),'member cannot issue invitations');
select public.eh_test_assert(public.eh_test_denied('select public.eh_save_service(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''{}''::jsonb)'),'pending member cannot publish');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select * from public.eh_create_invitation('e4f4d77c-21c5-4ea7-87e3-6e1267905d01') \gset invite_
select * from public.eh_create_invitation('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','bound@example.test') \gset bound_
select public.eh_test_assert(length(:'invite_code')=32,'invitation has 128 bits of randomness');
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select public.eh_test_assert(public.eh_request_membership('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','Member One','+19145550123',:'invite_code')='approved','individual invitation approves member');
select public.eh_save_service('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"name":"Member One","phone":"+19145550123","phoneIsWhatsApp":true,"category":"Limpieza","title":"Limpieza de hogares","description":"Limpieza de hogares y oficinas con cita previa.","zone":"Bronx","offering":true}') as id \gset service_
select public.eh_test_assert(public.eh_test_denied('select public.eh_save_service(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''{"name":"Member One","phone":"0000000000","category":"Limpieza","title":"Limpieza de hogares","description":"Limpieza de hogares y oficinas con cita previa.","zone":"Bronx","offering":true}''::jsonb)'),'production rejects zero placeholder phone');
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
select public.eh_test_assert(public.eh_request_membership('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','Other Member','+19145550124',:'invite_code')='invalid_invitation','invitation cannot be reused');
select public.eh_test_assert(public.eh_request_membership('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','Other Member','+19145550124',:'bound_code')='invalid_invitation','email-bound invitation rejects different email');
select public.eh_test_assert((select count(*) from public.eh_profiles)=0,'other user cannot read member private profile');
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
select public.eh_test_assert(public.eh_request_membership('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','Bound Member','+19145550125',:'bound_code')='approved','email-bound invitation accepts matching verified email');
insert into public.eh_favorites(user_id,service_id) values('55555555-5555-4555-8555-555555555555',:'service_id');
select public.eh_test_assert((select count(*) from public.eh_favorites)=1,'approved member can save public service');
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
select public.eh_test_assert((select count(*) from public.eh_favorites)=0,'favorites are private');
select public.eh_test_assert(public.eh_test_denied('insert into public.eh_favorites(user_id,service_id) values(''44444444-4444-4444-8444-444444444444'',''' || :'service_id' || ''')'),'non-member cannot add favorites');
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.eh_test_assert(public.eh_test_denied('select * from public.eh_services'),'anonymous visitors cannot read the directory');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.eh_review_membership('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','22222222-2222-4222-8222-222222222222','suspended');
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.eh_test_assert(public.eh_test_denied('select * from public.eh_services'),'anonymous visitors still cannot read the directory');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
select public.eh_test_assert((select count(*) from public.eh_services where id=:'service_id')=0,'suspended member disappears from the directory');
select public.eh_test_assert((select count(*) from public.eh_services)=0,'non-member signed-in user cannot read the directory');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select public.eh_test_assert(public.eh_request_membership('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','Member One','+19145550123')='suspended','suspended member cannot rejoin');
select public.eh_test_assert(public.eh_test_denied('select public.eh_save_service(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''{}''::jsonb)'),'suspended member cannot edit services');
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
select public.eh_request_membership('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','Other Member','+19145550124','BAD') from generate_series(1,8);
select public.eh_test_assert(public.eh_request_membership('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','Other Member','+19145550124','BAD')='rate_limited','invalid invite attempts are rate limited across calls');
reset role;
set local role service_role;
select count(*) as count from public.eh_claim_notifications('11111111-1111-4111-8111-111111111111') \gset notification_
reset role;
select public.eh_test_assert(:'notification_count'::int>0,'service-role worker can lease queued emails');
select public.eh_test_assert((select count(*) from public.eh_invitations where code_hash=extensions.digest(:'invite_code','sha256') and uses=1)=1,'code is hashed and consumed once');

-- Acceso por código corto
reset role;
insert into auth.users(id,email,email_confirmed_at) values
 ('77777777-7777-4777-8777-777777777777',null,null),
 ('88888888-8888-4888-8888-888888888888',null,null);
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select * from public.eh_create_invite_code('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','Doña Rosa') \gset short_
select public.eh_test_assert(:'short_code' ~ '^[A-Z2-9]{4}-[A-Z2-9]{4}$','short code is easy to type (XXXX-XXXX)');
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
select public.eh_test_assert(public.eh_test_denied('select public.eh_create_invite_code(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'')'),'anonymous session cannot create codes');
select public.eh_test_assert((select count(*) from public.eh_services)=0,'anonymous session without membership sees no services');
select public.eh_test_assert(public.eh_redeem_code('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','ZZZZ-ZZZZ')='invalid_code','wrong code is rejected');
select public.eh_test_assert(public.eh_redeem_code('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',lower(:'short_code'))='approved','code works in lowercase and with the dash');
select public.eh_test_assert((select name from public.eh_profiles limit 1)='Doña Rosa','member name defaults to the invitation label');
select public.eh_test_assert((select count(*) from public.eh_services where id=:'service_id')=0,'suspended member service stays hidden');
select set_config('request.jwt.claim.sub','88888888-8888-4888-8888-888888888888',true);
select public.eh_test_assert(public.eh_redeem_code('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',:'short_code')='invalid_code','a code cannot be used twice');
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
select public.eh_test_assert(public.eh_save_service('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"name":"Rosa","phone":"+19145550199","category":"Cocina","title":"Comida casera","description":"Preparo comida casera por encargo para eventos.","zone":"Bronx","offering":true}') is not null,'code member can publish without email');
reset role;

-- Roles: viewer mira, editor edita, admin asigna
reset role;
insert into auth.users(id,email,email_confirmed_at) values
 ('99999999-9999-4999-8999-999999999991','viewer@example.test',now()),
 ('99999999-9999-4999-8999-999999999992','editor@example.test',now());
insert into public.eh_members(church_id,user_id,status,role) values
 ('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','99999999-9999-4999-8999-999999999991','approved','member'),
 ('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','99999999-9999-4999-8999-999999999992','approved','member');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.eh_set_role('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','99999999-9999-4999-8999-999999999991','viewer');
select public.eh_set_role('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','99999999-9999-4999-8999-999999999992','editor');
select public.eh_test_assert(public.eh_test_denied('select public.eh_set_role(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''11111111-1111-4111-8111-111111111111'',''member'')'),'admin cannot change own role');
select public.eh_test_assert((select count(*) from public.eh_admin_people('e4f4d77c-21c5-4ea7-87e3-6e1267905d01'))>=4,'admin sees the people table');
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999991',true);
select public.eh_test_assert((select count(*) from public.eh_admin_people('e4f4d77c-21c5-4ea7-87e3-6e1267905d01'))>=4,'viewer sees the people table');
select public.eh_test_assert(public.eh_test_denied('select public.eh_create_invite_code(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''X'')'),'viewer cannot create codes');
select public.eh_test_assert(public.eh_test_denied('select public.eh_admin_update_member(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''22222222-2222-4222-8222-222222222222'',''Nuevo'',null,null)'),'viewer cannot edit people');
select public.eh_test_assert(public.eh_test_denied('select public.eh_set_role(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''22222222-2222-4222-8222-222222222222'',''admin'')'),'viewer cannot assign roles');
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
select public.eh_test_assert((select count(*) from public.eh_create_invite_code('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','Pedro','14','+19145550111'))=1,'editor can create codes');
select public.eh_admin_update_member('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','22222222-2222-4222-8222-222222222222','Member Editado','+19145550123','https://x.test/a.jpg');
select public.eh_test_assert((select name from public.eh_admin_people('e4f4d77c-21c5-4ea7-87e3-6e1267905d01') where user_id='22222222-2222-4222-8222-222222222222')='Member Editado','editor can edit a person');
select public.eh_test_assert(public.eh_test_denied('select public.eh_admin_update_member(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''11111111-1111-4111-8111-111111111111'',''Hack'',null,null)'),'editor cannot edit an admin');
select public.eh_test_assert(public.eh_test_denied('select public.eh_set_role(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''22222222-2222-4222-8222-222222222222'',''admin'')'),'editor cannot assign roles');
select public.eh_review_membership('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','22222222-2222-4222-8222-222222222222','approved');
reset role;

-- Anuncios y eventos
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
select public.eh_save_post('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"kind":"event","title":"Cena de hermanos","description":"Una noche juntos","starts_at":"2099-01-01T20:00:00Z","visibility":"public","rsvp_enabled":true,"capacity":3,"max_per_person":2,"photos":["https://x.test/1.jpg"]}') as id \gset pub_
select public.eh_save_post('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"kind":"announcement","title":"Solo con enlace","description":"Privado","visibility":"link"}') as id \gset lnk_
select public.eh_save_post('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"kind":"announcement","title":"Solo miembros","description":"Para la comunidad","visibility":"members"}') as id \gset mem_
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999991',true);
select public.eh_test_assert(public.eh_test_denied('select public.eh_save_post(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''{"kind":"announcement","title":"Hack","description":"x"}''::jsonb)'),'viewer cannot publish posts');
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.eh_test_assert((select count(*) from public.eh_posts)=1,'anonymous sees only public posts');
select public.eh_test_assert((select count(*) from public.eh_get_post((select slug from public.eh_posts limit 1)))=1,'public post readable by slug');
reset role;
select slug as lnk_slug from public.eh_posts where title='Solo con enlace' \gset
select slug as mem_slug from public.eh_posts where title='Solo miembros' \gset
select slug as pub_slug from public.eh_posts where title='Cena de hermanos' \gset
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.eh_test_assert((select count(*) from public.eh_get_post(:'lnk_slug'))=1,'link-only post readable with the link');
select public.eh_test_assert((select count(*) from public.eh_get_post(:'mem_slug'))=0,'members-only post hidden from anonymous');
select public.eh_test_assert(public.eh_rsvp(:'pub_slug','Ana Pérez','+19145550101',2)='ok','anonymous can RSVP to public event');
select public.eh_test_assert(public.eh_rsvp(:'pub_slug','Ana Pérez','+19145550101',1)='already','same phone cannot register twice');
select public.eh_test_assert(public.eh_rsvp(:'pub_slug','Luis Gómez','+19145550102',3)='too_many','per-person maximum is enforced');
select public.eh_test_assert(public.eh_rsvp(:'pub_slug','Luis Gómez','+19145550102',2)='full','capacity is enforced');
select public.eh_test_assert(public.eh_rsvp(:'pub_slug','Luis Gómez','+19145550102',1)='ok','last seat can be taken');
select public.eh_test_assert(public.eh_rsvp(:'pub_slug','X','123',1)='invalid','invalid RSVP rejected');
select public.eh_test_assert(public.eh_rsvp(:'mem_slug','Ana Pérez','+19145550101',1)='closed','RSVP closed when not enabled');
select public.eh_test_assert(public.eh_test_denied('select * from public.eh_rsvps'),'anonymous cannot read RSVPs');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select public.eh_test_assert((select count(*) from public.eh_get_post(:'mem_slug'))=1,'members-only post readable by an approved member');
select public.eh_test_assert((select count(*) from public.eh_posts)=2,'approved member sees public + members posts');
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999991',true);
select public.eh_test_assert((select count(*) from public.eh_rsvps)=2,'viewer can read RSVPs');
reset role;
-- Notificaciones push
set local role anon;
select public.eh_test_assert(public.eh_push_subscribe('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','https://push.test/abc','BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM','tBHItJI5svbpez7KI4CCXg','es')='ok','anonymous can subscribe to push');
select public.eh_test_assert(public.eh_push_subscribe('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','http://insecure.test/x','BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM','tBHItJI5svbpez7KI4CCXg','es')='invalid','non-https endpoint rejected');
select public.eh_test_assert(public.eh_test_denied('select * from public.eh_push_subscriptions'),'anonymous cannot read push subscriptions');
reset role;

-- Borrado por el administrador y fotos del servicio
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999991',true);
select public.eh_test_assert(public.eh_test_denied('select public.eh_admin_delete_service(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''22222222-2222-4222-8222-222222222222'')'),'viewer cannot delete services');
select public.eh_test_assert(public.eh_test_denied('select public.eh_admin_delete_member(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''22222222-2222-4222-8222-222222222222'')'),'viewer cannot delete people');
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
select public.eh_test_assert(public.eh_test_denied('select public.eh_admin_delete_member(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''22222222-2222-4222-8222-222222222222'')'),'editor cannot delete people');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.eh_admin_update_member('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','22222222-2222-4222-8222-222222222222','Member Editado','+19145550123',null,'{"category":"Limpieza","title":"Limpieza de hogares","description":"Limpieza de hogares y oficinas con cita previa.","zone":"Bronx, Yonkers","offering":true,"languages":["es","en"],"photos":["https://x.test/1.jpg","https://x.test/2.jpg"]}'::jsonb);
select public.eh_test_assert((select cardinality(photos) from public.eh_services where user_id='22222222-2222-4222-8222-222222222222')=2,'admin can add service photos');
select public.eh_test_assert((select languages from public.eh_services where user_id='22222222-2222-4222-8222-222222222222') @> array['es','en'],'service stores both languages');
select public.eh_test_assert(public.eh_test_denied('select public.eh_admin_delete_member(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''11111111-1111-4111-8111-111111111111'')'),'admin cannot delete themselves');
select public.eh_admin_delete_service('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','22222222-2222-4222-8222-222222222222');
select public.eh_test_assert((select count(*) from public.eh_services where user_id='22222222-2222-4222-8222-222222222222')=0,'admin can delete a service');
select public.eh_admin_delete_member('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','22222222-2222-4222-8222-222222222222');
select public.eh_test_assert((select count(*) from public.eh_members where user_id='22222222-2222-4222-8222-222222222222')=0,'admin can delete a person');
reset role;

-- Directorio de hermanos y seguridad del equipo
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
select public.eh_save_person('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"name":"Hermano Juan","phone":"+19145550177","address":"Bronx","ministries":["Ujier","Ujier","Alabanza"]}') as id \gset person_
select public.eh_test_assert((select cardinality(ministries) from public.eh_people where id=:'person_id')=2,'editor can add a person to the directory');
select public.eh_test_assert(public.eh_test_denied('select public.eh_delete_person(''' || :'person_id' || ''')'),'editor cannot delete from the directory');
select public.eh_test_assert(public.eh_test_denied('update public.eh_people set name=''Hack'''),'no direct writes to the directory');
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999991',true);
select public.eh_test_assert((select count(*) from public.eh_people)=0,'viewer cannot read the directory of people');
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
select public.eh_test_assert((select count(*) from public.eh_people)=0,'non-member cannot read the directory of people');
select public.eh_test_assert(public.eh_test_denied('select public.eh_save_person(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''{"name":"Intruso"}''::jsonb)'),'non-staff cannot add people');
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.eh_test_assert(public.eh_test_denied('select * from public.eh_people'),'anonymous cannot read people');
reset role;
-- Una sesion sin correo verificado no tiene permisos de equipo aunque tuviera el rol
update public.eh_members set role='editor' where user_id='77777777-7777-4777-8777-777777777777';
set local role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
select public.eh_test_assert((select count(*) from public.eh_people)=0,'code session never gets staff access');
reset role;
update public.eh_members set role='member' where user_id='77777777-7777-4777-8777-777777777777';
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ begin
 perform public.eh_set_role('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','77777777-7777-4777-8777-777777777777','editor');
 raise exception 'FAIL: code session was made editor';
exception when raise_exception then
 if sqlerrm like 'FAIL:%' then raise; end if;
 raise notice 'PASS: code session cannot be made editor';
end $$;
select public.eh_delete_person(:'person_id');
select public.eh_test_assert((select count(*) from public.eh_people)=0,'admin can delete from the directory');

-- Publicaciones en dos idiomas y cierre por hora
select public.eh_save_post('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"kind":"event","title":"Culto especial","description":"En español","starts_at":"2000-01-01T20:00:00Z","title_en":"Special service","description_en":"In English","starts_at_en":"2099-01-01T20:00:00Z","photos_en":["https://x.test/en.jpg"],"rsvp_enabled":true}') as id \gset bi_
select slug as bi_slug from public.eh_posts where id=:'bi_id' \gset
select public.eh_test_assert((select title_en='Special service' and cardinality(photos_en)=1 from public.eh_get_post(:'bi_slug')),'English version is stored and returned');
select public.eh_test_assert(public.eh_rsvp(:'bi_slug','Ana Perez','+19145550101',1)='ok','RSVP open while one language is still upcoming');
select public.eh_save_post('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',jsonb_build_object('id',:'bi_id','kind','event','title','Culto especial','description','Ya paso','starts_at',now()-interval '1 minute','rsvp_enabled',true));
select public.eh_test_assert(public.eh_rsvp(:'bi_slug','Luis Gomez','+19145550102',1)='closed','RSVP closes when the hour passes');
reset role;


-- Sincronizacion con cuentas e importacion
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
select public.eh_save_person('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"name":"Rosa","family":"Familia Rosa","phone":"+19145550199"}') as id \gset rosa_
select public.eh_test_assert(public.eh_sync_accounts('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',array['77777777-7777-4777-8777-777777777777']::uuid[])=1,'account is synced to the directory');
select public.eh_test_assert((select count(*) from public.eh_people where id=:'rosa_id')=1,'directory keeps the person');
select public.eh_test_assert((select count(*) from public.eh_people where user_id='77777777-7777-4777-8777-777777777777')=1,'one record per account');
select public.eh_test_assert(public.eh_sync_accounts('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',array['77777777-7777-4777-8777-777777777777']::uuid[])=0,'syncing twice does not duplicate');
select id as linked_id from public.eh_people where user_id='77777777-7777-4777-8777-777777777777' \gset
select public.eh_save_person('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',jsonb_build_object('id',:'linked_id','name','Rosa Actualizada','phone','+19145550188'));
reset role;
select public.eh_test_assert((select name='Rosa Actualizada' and phone='+19145550188' from public.eh_profiles where user_id='77777777-7777-4777-8777-777777777777'),'directory edit updates the account');
set local role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
select public.eh_save_service('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"name":"Rosa Nueva","phone":"+19145550199","category":"Cocina","title":"Comida casera","description":"Preparo comida casera por encargo para eventos.","zone":"Bronx","offering":true}');
reset role;
select public.eh_test_assert((select name='Rosa Nueva' and phone='+19145550199' from public.eh_people where user_id='77777777-7777-4777-8777-777777777777'),'account edit updates the directory');
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
select public.eh_test_assert(public.eh_import_people('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','[{"name":"Ana Lopez","phone":"+19145550200","ministries":["Ujier"],"status":"visitor"},{"name":"Sin Numero"},{"name":"ana  lópez","phone":"+19145550200","address":"Bronx"},{"name":"Ana Lopez","phone":"+19145550200"}]')='{"added":1,"updated":1,"skipped":2}'::jsonb,'import adds, completes blanks and skips the rest');
select public.eh_test_assert((select address='Bronx' and status='visitor' from public.eh_people where phone='+19145550200'),'import never overwrites data');
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999991',true);
select public.eh_test_assert(public.eh_test_denied('select public.eh_import_people(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''[]''::jsonb)'),'viewer cannot import');
select public.eh_test_assert(public.eh_test_denied('select public.eh_sync_accounts(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',''{}''::uuid[])'),'viewer cannot sync accounts');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.eh_admin_delete_member('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','77777777-7777-4777-8777-777777777777');
select public.eh_test_assert((select count(*)=1 and count(user_id)=0 from public.eh_people where name='Rosa Nueva'),'deleting an account keeps the directory record');
reset role;


-- Nombre y telefono obligatorios; cuentas una por una
reset role;
insert into auth.users(id,email,email_confirmed_at) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','sintel@example.test',now());
insert into public.eh_members(church_id,user_id,status,role) values ('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','approved','member');
insert into public.eh_profiles(church_id,user_id,name) values ('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Sin Telefono');
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
select public.eh_test_assert(public.eh_sync_accounts('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']::uuid[])=0,'account without phone is not added');
do $$ begin
 perform public.eh_save_person('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"name":"Nadie"}');
 raise exception 'FAIL: saved without phone';
exception when raise_exception then
 if sqlerrm like 'FAIL:%' then raise; end if;
 raise notice 'PASS: phone is required';
end $$;
select public.eh_save_person('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"name":"Con Telefono","phone":"+19145550333","user_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}');
reset role;
select public.eh_test_assert((select count(*) from public.eh_people where user_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')=1,'account can be added one by one');
select public.eh_test_assert((select name='Con Telefono' and phone='+19145550333' from public.eh_profiles where user_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'completing the data also updates the account');


-- Parqueo fijo de miembros y parqueo por dia de visitantes
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
select public.eh_save_person('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"name":"Fijo Uno","phone":"+19145550401","parking_spot":"a1","car_make":"Toyota","car_plate":"abc123"}') as id \gset fixed_
select public.eh_save_person('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"name":"Visita Uno","phone":"+19145550402","status":"visitor","parking_spot":"Z9"}') as id \gset v1_
select public.eh_save_person('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"name":"Visita Dos","phone":"+19145550403","status":"visitor"}') as id \gset v2_
select public.eh_test_assert((select parking_spot='A1' and car_plate='ABC123' from public.eh_people where id=:'fixed_id'),'member keeps a fixed spot and car');
select public.eh_test_assert((select parking_spot is null from public.eh_people where id=:'v1_id'),'visitor has no fixed spot');
select public.eh_set_visit('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',:'v1_id','2026-12-13','7');
select public.eh_set_visit('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',:'v1_id','2026-12-20','8');
select public.eh_test_assert((select count(*) from public.eh_parking_visits where person_id=:'v1_id')=2,'visitor gets a spot per day');
create temp table visit_errors(label text, statement text) on commit drop;
insert into visit_errors values
 ('spot cannot be given twice the same day', format('select public.eh_set_visit(%L,%L,%L,%L)', 'e4f4d77c-21c5-4ea7-87e3-6e1267905d01', :'v2_id', '2026-12-13', '7')),
 ('a member fixed spot cannot be given to a visitor', format('select public.eh_set_visit(%L,%L,%L,%L)', 'e4f4d77c-21c5-4ea7-87e3-6e1267905d01', :'v2_id', '2026-12-13', 'a1')),
 ('only visitors get daily spots', format('select public.eh_set_visit(%L,%L,%L,%L)', 'e4f4d77c-21c5-4ea7-87e3-6e1267905d01', :'fixed_id', '2026-12-13', '9'));
do $$ declare e record; begin
 for e in select * from visit_errors loop
  begin execute e.statement; raise exception 'FAIL: %', e.label;
  exception when raise_exception then if sqlerrm like 'FAIL:%' then raise; end if; raise notice 'PASS: %', e.label; end;
 end loop;
end $$;
select public.eh_set_visit('e4f4d77c-21c5-4ea7-87e3-6e1267905d01',:'v2_id','2026-12-20','7');
select public.eh_test_assert((select count(*) from public.eh_parking_visits where spot='7')=2,'same spot is free another day');
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999991',true);
select public.eh_test_assert((select count(*) from public.eh_parking_visits)=0,'viewer cannot read visitor parking');
select public.eh_test_assert(public.eh_test_denied('select public.eh_set_visit(''e4f4d77c-21c5-4ea7-87e3-6e1267905d01'',gen_random_uuid(),current_date,''1'')'),'viewer cannot assign parking');
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select public.eh_test_assert(public.eh_test_denied('select * from public.eh_parking_visits'),'anonymous cannot read parking');
reset role;

-- Fotos de miembros: el administrador puede subirlas; quien solo ve, no
grant usage on schema storage to authenticated;
grant insert on storage.objects to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
insert into storage.objects(bucket_id,name) values('eh-people','e4f4d77c-21c5-4ea7-87e3-6e1267905d01/foto.jpg');
select public.eh_test_assert(true,'editor can upload a member photo');
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999991',true);
select public.eh_test_assert(public.eh_test_denied('insert into storage.objects(bucket_id,name) values(''eh-people'',''e4f4d77c-21c5-4ea7-87e3-6e1267905d01/otra.jpg'')'),'viewer cannot upload a member photo');
select public.eh_test_assert(public.eh_test_denied('select public.eh_log_account(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),''editor'')'),'accounts log is server only');
reset role;

-- Un evento puede publicarse sin dia ni hora
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
select public.eh_save_post('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"kind":"event","title":"Sin horario","description":"Evento sin dia ni hora todavia"}') as id \gset nodate_
select public.eh_test_assert((select starts_at is null from public.eh_posts where id=:'nodate_id'),'event can be saved without a time');
reset role;

-- Idiomas de los miembros
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
select public.eh_save_person('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','{"name":"Habla Varios","phone":"+19145550777","languages":["Español","Francés"," "]}') as id \gset lang_
select public.eh_test_assert((select languages @> array['Español','Francés'] and array_length(languages,1)=2 from public.eh_people where id=:'lang_id'),'member languages are saved');
select public.eh_import_people('e4f4d77c-21c5-4ea7-87e3-6e1267905d01','[{"name":"Importa Idioma","phone":"+19145550778","languages":["Inglés"]}]');
select public.eh_test_assert((select languages = array['Inglés'] from public.eh_people where name='Importa Idioma'),'imported languages are saved');
reset role;

rollback;

