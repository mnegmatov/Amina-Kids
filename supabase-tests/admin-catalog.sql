begin;
insert into auth.users(id) values ('b0000000-0000-4000-8000-000000000001');
insert into public.admin_users(user_id) values ('b0000000-0000-4000-8000-000000000001');
grant select on public.products, public.product_variants to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000001',true);
do $$
declare
  v_product jsonb := '{"name":"Atomic QA","category_id":"girls","price":100,"images":[],"in_stock":true}';
  v_variants jsonb := '[{"color_name":"QA","color_hex":"#123456","size":"98","stock_quantity":5}]';
  v_expected jsonb;
  v_id bigint;
begin
  perform public.save_admin_product('qa-atomic',v_product,v_variants,'[]',true);
  select jsonb_agg(to_jsonb(v)),min(id) into v_expected,v_id from public.product_variants v where product_id='qa-atomic';
  perform public.save_admin_product('qa-atomic',v_product || '{"name":"Atomic edited"}',v_variants,v_expected,false);
  if (select id from public.product_variants where product_id='qa-atomic')<>v_id then
    raise exception 'SKU identity changed';
  end if;
  v_expected := jsonb_set(v_expected, '{0,stock_quantity}', '6');
  begin
    perform public.save_admin_product('qa-atomic',v_product || '{"name":"Stale"}',v_variants,v_expected,false);
    raise exception 'Stale inventory accepted';
  exception when serialization_failure then null;
  end;
  if (select stock_quantity from public.product_variants where product_id='qa-atomic')<>5
    or (select name from public.products where id='qa-atomic')<>'Atomic edited' then
    raise exception 'Stale save changed product';
  end if;
  select jsonb_agg(to_jsonb(v)) into v_expected from public.product_variants v where product_id='qa-atomic';
  begin
    perform public.save_admin_product('qa-atomic',v_product || '{"name":"Invalid"}',
      '[{"color_name":"QA","color_hex":"#123456","size":"98","stock_quantity":-1}]',v_expected,false);
    raise exception 'Negative inventory accepted';
  exception when invalid_parameter_value then null;
  end;
  perform public.set_admin_product_archived('qa-atomic',true);
  if not exists(select 1 from public.products where id='qa-atomic' and archived_at is not null) then
    raise exception 'Archive did not persist';
  end if;
  perform public.set_admin_product_archived('qa-atomic',false);
  if not exists(select 1 from public.products where id='qa-atomic' and archived_at is null) then
    raise exception 'Restore did not persist';
  end if;
  perform public.delete_admin_product('qa-atomic');
  if exists(select 1 from public.products where id='qa-atomic') then raise exception 'Delete failed'; end if;
end $$;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000002',true);
do $$ begin
  begin
    perform public.set_admin_product_archived('qa-atomic',true);
    raise exception 'Non-admin archive accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_admin_product('qa-atomic');
    raise exception 'Non-admin delete accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
insert into public.products(id, name, price, in_stock, archived_at)
values ('qa-visible', 'Visible', 1, true, null), ('qa-archived', 'Archived', 1, true, now());
set local role anon;
do $$ begin
  if not exists(select 1 from public.products where id='qa-visible')
    or exists(select 1 from public.products where id='qa-archived') then
    raise exception 'Archive visibility for guests is incorrect';
  end if;
end $$;
rollback;
