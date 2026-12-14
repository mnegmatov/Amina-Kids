begin;
insert into auth.users(id) values ('d0000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into public.admin_users(user_id) values ('d0000000-0000-4000-8000-000000000001') on conflict do nothing;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);

-- 1. Collection without cover image succeeds
insert into public.product_collections(id, name, cover_url)
values ('d0000000-0000-4000-8000-000000000010', 'Без обложки', null);

-- 2. Product only inside that collection via atomic placement RPC
select public.save_admin_product_placement(
  'qa-col-only',
  '{"name":"Платье из коллекции","category_id":"girls","price":250,"images":[],"show_on_home":false,"show_in_catalog":false,"collection_id":"d0000000-0000-4000-8000-000000000010"}'::jsonb,
  '[{"color_name":"Молочный","color_hex":"#F5EFE6","size":"98","stock_quantity":2}]'::jsonb,
  '[]'::jsonb,
  true
);

-- 3. Deleting the collection preserves the product and satisfies placement constraints
do $$
declare
  v_res jsonb;
  v_look_id uuid;
  v_unused boolean;
begin
  v_res := public.delete_admin_product_collection('d0000000-0000-4000-8000-000000000010');
  if (v_res ->> 'deleted')::boolean is not true then
    raise exception 'Collection was not deleted';
  end if;
  if not exists (
    select 1 from public.products
    where id = 'qa-col-only' and collection_id is null and show_in_catalog = true
  ) then
    raise exception 'Detached product was lost or not moved to catalog';
  end if;

  -- 4. Create & verify shop look + pin + unused storage check
  v_look_id := public.save_admin_shop_look(
    null,
    '{"title":"QA Look","image_url":"https://test.supabase.co/storage/v1/object/public/product-images/looks/a.jpg","image_width":1400,"image_height":800,"is_published":true,"is_active":true,"sort_order":0}'::jsonb,
    '[{"product_id":"qa-col-only","color_name":"Молочный","label":"Платье","x_percent":42.5,"y_percent":55.25,"sort_order":1}]'::jsonb
  );

  if not exists (select 1 from public.shop_look_pins where look_id = v_look_id and x_percent = 42.5) then
    raise exception 'Look pin did not persist';
  end if;

  v_unused := public.is_storage_image_unused('https://test.supabase.co/storage/v1/object/public/product-images/looks/a.jpg');
  if v_unused then
    raise exception 'Look image reported unused while still referenced';
  end if;

  perform public.delete_admin_shop_look(v_look_id);
  v_unused := public.is_storage_image_unused('https://test.supabase.co/storage/v1/object/public/product-images/looks/a.jpg');
  if not v_unused then
    raise exception 'Look image should report unused after look deletion';
  end if;
end $$;

-- 5. Non-admin cannot create or delete looks/collections
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000099', true);
do $$ begin
  begin
    perform public.save_admin_shop_look(null, '{"title":"Hack"}'::jsonb, '[]'::jsonb);
    raise exception 'Non-admin created a shop look';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_admin_product_collection('d0000000-0000-4000-8000-000000000010');
    raise exception 'Non-admin deleted collection';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
