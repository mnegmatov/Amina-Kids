begin;
insert into auth.users(id) values ('de200000-0000-4000-8000-000000000001');
insert into public.admin_users(user_id) values ('de200000-0000-4000-8000-000000000001');
insert into public.products(id, name, price, in_stock)
values ('quick-stock-qa', 'QA товар', 100, true);
insert into public.product_variants(product_id, color_name, color_hex, size, stock_quantity)
values ('quick-stock-qa', 'Красный', '#ff0000', '98', 4);
select set_config('test.stock_variant', (select id::text from public.product_variants where product_id = 'quick-stock-qa'), true);
set local role authenticated;
select set_config('request.jwt.claim.sub','de200000-0000-4000-8000-000000000002',true);
do $$ begin
  begin
    perform public.set_admin_variant_stock('quick-stock-qa', current_setting('test.stock_variant')::bigint, 4, 0);
    raise exception 'Ordinary user changed stock';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub','de200000-0000-4000-8000-000000000001',true);
select public.set_admin_variant_stock('quick-stock-qa', current_setting('test.stock_variant')::bigint, 4, 0);
do $$ begin
  begin
    perform public.set_admin_variant_stock('quick-stock-qa', current_setting('test.stock_variant')::bigint, 4, 9);
    raise exception 'Stale stock change overwrote stock';
  exception when serialization_failure then null;
  end;
  if exists(select 1 from public.products where id = 'quick-stock-qa' and in_stock) then
    raise exception 'Availability did not update';
  end if;
end $$;
rollback;
