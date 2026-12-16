begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
do $$ begin
  if public.get_staff_session()->>'can_manage_staff' is distinct from 'true' then
    raise exception 'Owner without a configured factor cannot manage staff';
  end if;
  perform public.list_staff();
end $$;
reset role;
insert into auth.users(id,email) values
 ('b1000000-0000-4000-8000-000000000002','manager@example.test'),
 ('b1000000-0000-4000-8000-000000000003','seller@example.test');
insert into auth.sessions(id,user_id) values
 ('b2000000-0000-4000-8000-000000000001','b1000000-0000-4000-8000-000000000001'),
 ('b2000000-0000-4000-8000-000000000002','b1000000-0000-4000-8000-000000000002'),
 ('b2000000-0000-4000-8000-000000000003','b1000000-0000-4000-8000-000000000003');
insert into auth.mfa_factors(user_id,status) values
 ('b1000000-0000-4000-8000-000000000001','verified'),
 ('b1000000-0000-4000-8000-000000000002','verified'),
 ('b1000000-0000-4000-8000-000000000003','verified');
insert into public.orders(id,full_name,phone,status) values ('b3000000-0000-4000-8000-000000000001','QA excluded from audit','992000000000','pending');
set local role service_role;
select public.register_staff('b1000000-0000-4000-8000-000000000002','QA manager','manager@example.test','manager','b1000000-0000-4000-8000-000000000001');
select public.register_staff('b1000000-0000-4000-8000-000000000003','QA seller','seller@example.test','seller','b1000000-0000-4000-8000-000000000001');

reset role;
delete from auth.mfa_factors where user_id='b1000000-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000003',true);
do $$ begin
  perform set_config('request.jwt.claims','{"aal":"aal1","amr":[{"method":"otp"}],"session_id":"b2000000-0000-4000-8000-000000000003"}',true);
  if amina_staff.has_access('orders') then raise exception 'Recovery granted access'; end if;
  perform set_config('request.jwt.claims','{"aal":"aal1","amr":[{"method":"password"}],"session_id":"b2000000-0000-4000-8000-000000000002"}',true);
  if amina_staff.has_access('orders') then raise exception 'Wrong session accepted'; end if;
  perform set_config('request.jwt.claims','{"aal":"aal1","amr":[{"method":"password"}],"session_id":"b2000000-0000-4000-8000-000000000003"}',true);
  if not amina_staff.has_access('orders') or amina_staff.has_access('catalog') or amina_staff.has_access('staff') then raise exception 'Password role permissions incorrect'; end if;
end $$;
reset role;
insert into auth.mfa_factors(user_id,status) values ('b1000000-0000-4000-8000-000000000003','verified');
set local role authenticated;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"aal":"aal1","amr":[{"method":"password"}],"session_id":"b2000000-0000-4000-8000-000000000003"}',true);
do $$ begin
  if exists(select from public.orders where id='b3000000-0000-4000-8000-000000000001') then raise exception 'AAL1 saw orders'; end if;
end $$;
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"b2000000-0000-4000-8000-000000000003"}',true);
update public.orders set status='confirmed' where id='b3000000-0000-4000-8000-000000000001';
do $$ begin
  if not exists(select from public.orders where id='b3000000-0000-4000-8000-000000000001' and status='confirmed') then raise exception 'Seller cannot update order status'; end if;
  begin
    update public.orders set full_name='changed' where id='b3000000-0000-4000-8000-000000000001';
    raise exception 'Seller overwrote customer data';
  exception when insufficient_privilege then null; end;
  begin
    perform public.delete_admin_product('qa');
    raise exception 'Seller reached catalog RPC';
  exception when insufficient_privilege then null; end;
  begin
    perform public.update_staff('b1000000-0000-4000-8000-000000000003','Escalated','manager',false);
    raise exception 'Seller escalated role';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects(bucket_id,name) values('product-images','qa.png');
    raise exception 'Seller wrote Storage';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"b2000000-0000-4000-8000-000000000002"}',true);
insert into storage.objects(bucket_id,name) values('product-images','qa-manager.png');
select public.save_admin_product_placement('staff-qa','{"name":"Staff QA","category_id":"girls","price":80,"images":[]}', '[{"color_name":"Розовый","color_hex":"#E2A69B","size":"98","stock_quantity":5}]','[]',true);
do $$ begin
  if not exists(select from public.product_change_log where product_id='staff-qa' and actor_name='QA manager') then raise exception 'Catalog actor missing'; end if;
  begin
    update public.product_change_log set actor_name='spoof' where product_id='staff-qa';
    raise exception 'Manager changed product history';
  exception when insufficient_privilege then null; end;
  begin
    perform public.list_staff();
    raise exception 'Manager read staff list';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"b2000000-0000-4000-8000-000000000001"}',true);
select public.update_staff('b1000000-0000-4000-8000-000000000003','Renamed seller','seller',true);
do $$ begin
  if not exists(select from public.get_staff_journal(p_order=>'b3000000-0000-4000-8000-000000000001')
    where actor_name='QA seller' and before_values->>'status'='pending' and after_values->>'status'='confirmed'
    and not (after_values ? 'phone' or after_values ? 'full_name')) then raise exception 'Historical order actor or status missing'; end if;
end $$;

select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"b2000000-0000-4000-8000-000000000003"}',true);
do $$ begin
  if public.get_staff_session() is not null or exists(select from public.orders where id='b3000000-0000-4000-8000-000000000001')
  then raise exception 'Blocked token still works'; end if;
end $$;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"b2000000-0000-4000-8000-000000000002"}',true);
do $$ begin
  begin
    perform public.remove_staff('b1000000-0000-4000-8000-000000000003');
    raise exception 'Manager removed a colleague';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"b2000000-0000-4000-8000-000000000001"}',true);
do $$ begin
  begin
    perform public.remove_staff(auth.uid());
    raise exception 'Owner removed self';
  exception when insufficient_privilege then null; end;
  perform public.remove_staff('b1000000-0000-4000-8000-000000000002');
  begin
    perform public.update_staff('b1000000-0000-4000-8000-000000000002',null,null,false);
    raise exception 'Removed manager reactivated';
  exception when invalid_parameter_value then null; end;
  if not exists(select from public.get_staff_journal(p_operation=>'delete') where entity='staff' and before_values->>'display_name'='QA manager')
    or not exists(select from public.product_change_log where actor_name='QA manager') then raise exception 'Lost history'; end if;
end $$;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"b2000000-0000-4000-8000-000000000002"}',true);
do $$ begin
  if public.get_staff_session() is not null then raise exception 'Removed session still works'; end if;
  begin
    insert into storage.objects(bucket_id,name) values('product-images','removed.png');
    raise exception 'Removed manager wrote Storage';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from amina_staff.profiles where user_id='b1000000-0000-4000-8000-000000000002';
commit;
\ir ../supabase/migrations/20261216200000_restore_staff.sql
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"b2000000-0000-4000-8000-000000000001"}',true);
do $$ begin
  begin
    perform public.restore_staff('b1000000-0000-4000-8000-000000000003','seller@example.test','QA','manager');
    raise exception 'Restored blocked employee';
  exception when invalid_parameter_value then null; end;
  perform public.restore_staff('b1000000-0000-4000-8000-000000000002','MANAGER@example.test','QA','seller');
  if not exists(select from public.get_staff_journal(p_operation=>'restore') where after_values->>'role'='seller') then raise exception 'Missing history'; end if;
end $$;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"b2000000-0000-4000-8000-000000000002"}',true);
do $$ begin
  if public.get_staff_session()->>'allowed' is distinct from 'false' then raise exception 'Old session active'; end if;
end $$;
do $$ begin
  begin
    perform public.restore_staff(auth.uid(),'manager@example.test','QA','manager');
    raise exception 'Self restore succeeded';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
