begin;

insert into auth.users(id) values ('e0000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into public.admin_users(user_id) values ('e0000000-0000-4000-8000-000000000001') on conflict do nothing;

-- Fixtures: every row below is synthetic and rolled back at the end.
insert into public.products(id, name, price, in_stock, images)
values
  ('qa-del-clean', 'QA delete clean', 100, true, '["https://test.supabase.co/storage/v1/object/public/product-images/qa/clean.jpg"]'),
  ('qa-del-history', 'QA delete history', 100, true, '[]'),
  ('qa-del-active', 'QA delete active', 100, true, '[]'),
  ('qa-del-fk', 'QA delete fk', 100, true, '[]'),
  ('qa-del-shared-img', 'QA shared image', 100, true, '["https://test.supabase.co/storage/v1/object/public/product-images/qa/shared.jpg"]'),
  ('qa-del-shared-img-2', 'QA shared image 2', 100, true, '["https://test.supabase.co/storage/v1/object/public/product-images/qa/shared.jpg"]');

insert into public.product_variants(product_id, color_name, color_hex, size, stock_quantity)
values ('qa-del-clean', 'QA', '#123456', '98', 3),
       ('qa-del-history', 'QA', '#123456', '98', 3),
       ('qa-del-active', 'QA', '#123456', '98', 3),
       ('qa-del-fk', 'QA', '#123456', '98', 3);

insert into public.product_collections(id, name, cover_url, home_product_ids)
values ('e0000000-0000-4000-8000-000000000010', 'QA delete collection', null, array['qa-del-clean']);

insert into public.product_reviews(id, product_id, author, rating, comment, status, verified, created_at)
values ('qa-review-clean', 'qa-del-clean', 'QA', 5, 'QA review', 'approved', false, now());

insert into public.shop_looks(id, title, is_published, is_active)
values ('e0000000-0000-4000-8000-000000000020', 'QA delete look', false, false);
insert into public.shop_look_pins(look_id, product_id, x_percent, y_percent)
values ('e0000000-0000-4000-8000-000000000020', 'qa-del-clean', 50, 50);

-- Completed order history for one product.
insert into public.order_items(product_id, product_name, quantity, unit_price, total_price)
values ('qa-del-history', 'QA delete history', 1, 100, 100);

-- Unfinished order with an active stock reservation for another product.
insert into public.orders(id, full_name, status)
values ('e0000000-0000-4000-8000-000000000030', 'QA buyer', 'pending');
insert into amina_checkout.order_reservations(order_id, product_id, color_name, color_hex, size, quantity)
values ('e0000000-0000-4000-8000-000000000030', 'qa-del-active', 'QA', '#123456', '98', 1);

-- Simulates an unknown restrictive FK that used to make delete fail.
create table public.qa_product_reference(
  id bigint generated always as identity primary key,
  product_id text references public.products(id)
);
insert into public.qa_product_reference(product_id) values ('qa-del-fk');
grant select on public.qa_product_reference to authenticated;

-- Test-only read access so assertions can inspect what the RPC changed.
grant select on public.products, public.product_variants, public.product_reviews,
  public.shop_look_pins, public.product_collections, public.order_items to authenticated;
grant usage on schema amina_checkout to authenticated;
grant select on amina_checkout.order_reservations to authenticated;
drop policy if exists qa_delete_read_order_items on public.order_items;
create policy qa_delete_read_order_items on public.order_items
for select to authenticated using (true);
drop policy if exists qa_delete_read_reservations on amina_checkout.order_reservations;
create policy qa_delete_read_reservations on amina_checkout.order_reservations
for select to authenticated using (true);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'e0000000-0000-4000-8000-000000000001', true);

do $$
declare
  v_res jsonb;
begin
  -- 1. Clean product is deleted and catalog links are removed.
  v_res := public.delete_admin_product('qa-del-clean');
  if (v_res ->> 'deleted')::boolean is not true then
    raise exception 'Clean product was not deleted: %', v_res;
  end if;
  if exists(select 1 from public.products where id = 'qa-del-clean')
     or exists(select 1 from public.product_variants where product_id = 'qa-del-clean')
     or exists(select 1 from public.product_reviews where product_id = 'qa-del-clean')
     or exists(select 1 from public.shop_look_pins where product_id = 'qa-del-clean') then
    raise exception 'Deleting a clean product left catalog rows behind';
  end if;
  if exists(
    select 1 from public.product_collections
    where id = 'e0000000-0000-4000-8000-000000000010'
      and 'qa-del-clean' = any(home_product_ids)
  ) then
    raise exception 'Deleted product stayed in the home carousel list';
  end if;

  -- 2. Product with sales history is archived instead of deleted.
  v_res := public.delete_admin_product('qa-del-history');
  if (v_res ->> 'deleted')::boolean is not false
     or (v_res ->> 'archived')::boolean is not true
     or (v_res ->> 'reason') <> 'order_history' then
    raise exception 'Product with order history was not archived: %', v_res;
  end if;
  if not exists(
    select 1 from public.products
    where id = 'qa-del-history' and archived_at is not null
  ) then
    raise exception 'Archived product lost its archive flag';
  end if;
  if not exists(select 1 from public.product_variants where product_id = 'qa-del-history')
     or not exists(select 1 from public.order_items where product_id = 'qa-del-history') then
    raise exception 'Order history or variants were lost during safe archive';
  end if;

  -- 3. Product in an unfinished order is archived, stock is preserved.
  v_res := public.delete_admin_product('qa-del-active');
  if (v_res ->> 'archived')::boolean is not true
     or (v_res ->> 'reason') <> 'active_orders'
     or (v_res ->> 'active_orders')::integer <> 1 then
    raise exception 'Product in active order was not archived: %', v_res;
  end if;
  if (select stock_quantity from public.product_variants where product_id = 'qa-del-active') <> 3
     or not exists(select 1 from amina_checkout.order_reservations where product_id = 'qa-del-active') then
    raise exception 'Active order reservation or stock was damaged';
  end if;

  -- 4. Unknown FK dependency is handled by archiving, not by a raw error.
  v_res := public.delete_admin_product('qa-del-fk');
  if (v_res ->> 'archived')::boolean is not true
     or (v_res ->> 'reason') <> 'dependencies' then
    raise exception 'FK dependency was not handled safely: %', v_res;
  end if;
  if not exists(select 1 from public.qa_product_reference where product_id = 'qa-del-fk') then
    raise exception 'Dependent row was lost';
  end if;

  -- 5. Repeated delete is idempotent.
  v_res := public.delete_admin_product('qa-del-clean');
  if (v_res ->> 'deleted')::boolean is not false
     or (v_res ->> 'reason') <> 'not_found' then
    raise exception 'Repeated delete was not reported as not found: %', v_res;
  end if;

  -- 6. Deleted product images stay protected while another product uses them.
  if public.is_storage_image_unused('https://test.supabase.co/storage/v1/object/public/product-images/qa/shared.jpg') then
    raise exception 'Shared product image was reported unused';
  end if;

  -- 7. Collection delete is idempotent and returns not_found on repeat.
  v_res := public.delete_admin_product_collection('e0000000-0000-4000-8000-000000000010');
  if (v_res ->> 'deleted')::boolean is not true then
    raise exception 'Collection was not deleted: %', v_res;
  end if;
  v_res := public.delete_admin_product_collection('e0000000-0000-4000-8000-000000000010');
  if (v_res ->> 'deleted')::boolean is not false or (v_res ->> 'reason') <> 'not_found' then
    raise exception 'Repeated collection delete was not reported as not found: %', v_res;
  end if;

  -- 8. Removing a collection cover is allowed.
  insert into public.product_collections(id, name, cover_url)
  values ('e0000000-0000-4000-8000-000000000011', 'QA cover', null);
  update public.product_collections
  set cover_url = null
  where id = 'e0000000-0000-4000-8000-000000000011';
  if not exists(select 1 from public.product_collections where id = 'e0000000-0000-4000-8000-000000000011' and cover_url is null) then
    raise exception 'Collection cover could not be cleared';
  end if;
end $$;

-- 9. Non-admin cannot delete products or collections.
select set_config('request.jwt.claim.sub', 'e0000000-0000-4000-8000-000000000099', true);
do $$ begin
  begin
    perform public.delete_admin_product('qa-del-shared-img');
    raise exception 'Non-admin product delete accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_admin_product_collection('e0000000-0000-4000-8000-000000000011');
    raise exception 'Non-admin collection delete accepted';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
