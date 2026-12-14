begin;
insert into public.products(id, name, price, in_stock)
values ('qa-placement-existing', 'Existing', 100, true);
do $$ begin
  if not exists(select 1 from public.products where id='qa-placement-existing' and show_on_home and show_in_catalog and collection_id is null) then
    raise exception 'Existing placement changed';
  end if;
end $$;
insert into auth.users(id) values ('c0000000-0000-4000-8000-000000000001');
insert into public.admin_users(user_id) values ('c0000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claim.sub','c0000000-0000-4000-8000-000000000001',true);
insert into public.product_collections(id,name,cover_url)
values ('c0000000-0000-4000-8000-000000000010','Летняя коллекция',
  'https://test.supabase.co/storage/v1/object/public/product-images/collections/cover.jpg');
do $$
declare
  v_product jsonb := '{"name":"Collection-only","catalog_details":{"country":"Таджикистан","ageBands":["2-3y","3-5y"]},"category_id":"girls","price":100,"images":[],"show_on_home":false,"show_in_catalog":false,"collection_id":"c0000000-0000-4000-8000-000000000010"}';
  v_variants jsonb := '[{"color_name":"QA","color_hex":"#123456","size":"98","stock_quantity":5}]';
begin
  perform public.save_admin_product_placement('qa-placement',v_product,v_variants,'[]',true);
  if not exists(select 1 from public.products where id='qa-placement' and not show_on_home and not show_in_catalog
    and catalog_details->>'country'='Таджикистан' and collection_id='c0000000-0000-4000-8000-000000000010') then
    raise exception 'Collection-only placement did not persist';
  end if;
  begin
    perform public.save_admin_product_placement('qa-invalid',v_product || '{"collection_id":null}',v_variants,'[]',true);
    raise exception 'Unplaced product accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.save_admin_product_placement('qa-invalid',v_product || '{"collection_id":"c0000000-0000-4000-8000-000000000099"}',v_variants,'[]',true);
    raise exception 'Missing collection accepted';
  exception when foreign_key_violation then null;
  end;
  if exists(select 1 from public.products where id='qa-invalid') then
    raise exception 'Failed placement left a product';
  end if;
end $$;
select set_config('request.jwt.claim.sub','c0000000-0000-4000-8000-000000000002',true);
do $$ begin
  begin
    insert into public.product_collections(name,cover_url) values ('Forbidden','https://test.supabase.co/storage/v1/object/public/product-images/collections/cover.jpg');
    raise exception 'Non-admin collection creation accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_admin_product_placement('qa-forbidden','{}','[]','[]',true);
    raise exception 'Non-admin placement save accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$ begin
  if not exists(select 1 from public.product_collections where name='Летняя коллекция') then
    raise exception 'Collection invisible to guests';
  end if;
end $$;
rollback;
