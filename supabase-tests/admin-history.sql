begin;
insert into auth.users(id) values ('de300000-0000-4000-8000-000000000001');
insert into public.admin_users(user_id) values ('de300000-0000-4000-8000-000000000001');
select set_config('request.jwt.claim.sub','de300000-0000-4000-8000-000000000001',true);
insert into public.products(id, name, price, in_stock)
values ('qa-history', 'Новое название', 200, true);
insert into public.product_variants(product_id, color_name, color_hex, size, stock_quantity)
values ('qa-history', 'Красный', '#ff0000', '98', 4);
update public.product_variants set stock_quantity = 3 where product_id = 'qa-history';
update public.products set price = 220 where id = 'qa-history';
update public.products set rating = 5 where id = 'qa-history';
insert into public.orders(id, status, promo_code, total_amount, created_at) values
  ('de300000-0000-4000-8000-000000000001', 'delivered', 'HISTORY', 119, '2026-03-19T23:00:00+05'),
  ('de300000-0000-4000-8000-000000000002', 'pending', null, 200, '2026-03-19T12:00:00+05'),
  ('de300000-0000-4000-8000-000000000003', 'cancelled', null, 200, '2026-03-19T12:00:00+05'),
  ('de300000-0000-4000-8000-000000000004', 'delivered', null, 300, '2026-03-20T00:00:00+05');
insert into public.order_items(order_id, product_id, product_name, color_name, size, quantity, unit_price, total_price) values
  ('de300000-0000-4000-8000-000000000001', 'qa-history', 'Жакет', 'Красный', '98', 2, 50, 100),
  ('de300000-0000-4000-8000-000000000001', 'qa-history', 'Жакет', 'Синий', '110', 1, 25, 25),
  ('de300000-0000-4000-8000-000000000002', 'qa-history', 'Жакет', 'Красный', '98', 1, 200, 200),
  ('de300000-0000-4000-8000-000000000003', 'qa-history', 'Жакет', 'Красный', '98', 1, 200, 200);
update public.products set archived_at = now() where id = 'qa-history';
set local role authenticated;
do $$
declare report jsonb := public.get_admin_sales_history('2026-03-19', '2026-03-19', 'Жакет', 'Красный', '98');
begin
  if (report->>'revenue')::numeric <> 119 or (report->>'orderedTotal')::numeric <> 319
    or (report->>'completedCount')::int <> 1 or (report->>'quantity')::int <> 2
    or (report->>'itemsTotal')::numeric <> 100 or (report->>'averageOrder')::numeric <> 119
    or (report#>>'{sales,0,items,0,product_name}') <> 'Жакет'
    or (report#>>'{sales,0,items,0,unit_price}')::numeric <> 50
    or (report#>>'{popular,0,quantity}')::int <> 2
    or (report#>>'{promos,0,promo_code}') <> 'HISTORY'
    or jsonb_array_length(report#>'{sales,0,items}') <> 1 then
    raise exception 'Unexpected sales report: %', report;
  end if;
  report := public.get_admin_sales_history('2026-03-19','2026-03-19','Жакет','Синий','98');
  if (report->>'completedCount')::int <> 0 then raise exception 'Filters matched separate items'; end if;
  if (select count(*) from public.product_change_log where product_id = 'qa-history') <> 5 then
    raise exception 'Unexpected history entries';
  end if;
  if not exists(
    select 1 from public.product_change_log where product_id = 'qa-history'
      and actor_id = auth.uid() and before_values = '{"price":200}' and after_values = '{"price":220}'
  ) or not exists(
    select 1 from public.product_change_log where product_id = 'qa-history'
      and actor_id = auth.uid() and before_values = '{"stock_quantity":4}' and after_values = '{"stock_quantity":3}'
  ) or not exists(select 1 from public.product_change_log where product_id = 'qa-history' and operation = 'archive') then
    raise exception 'Missing scoped before/after history or actor';
  end if;
  begin
    insert into public.product_change_log(product_id, entity, operation) values ('qa-history', 'product', 'insert');
    raise exception 'Client can forge history';
  exception when insufficient_privilege then null;
  end;
end;
$$;
select set_config('request.jwt.claim.sub','de300000-0000-4000-8000-000000000002',true);
do $$ begin
  if exists(select 1 from public.product_change_log where product_id = 'qa-history') then
    raise exception 'History visible to ordinary user';
  end if;
  begin
    perform public.get_admin_sales_history('2026-03-19','2026-03-19');
    raise exception 'Sales visible to ordinary user';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$ begin
  if has_table_privilege('public.product_change_log','select') then
    raise exception 'History visible to guests';
  end if;
  if has_function_privilege('public.get_admin_sales_history(date,date,text,text,text,integer)','execute') then
    raise exception 'Sales callable by guests';
  end if;
end $$;
rollback;
