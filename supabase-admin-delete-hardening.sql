-- Apply after supabase-collections-management.sql and supabase-shop-looks.sql.
-- Makes product deletion safe when order history or other references exist:
-- the product is archived instead of raising a generic foreign-key error,
-- and order history is never removed. Also re-asserts nullable collection
-- covers so an older schema cannot block removing a cover image.
begin;

do $$
begin
  if to_regclass('public.product_collections') is not null then
    alter table public.product_collections alter column cover_url drop not null;
  end if;
end $$;

-- Replace every old cover_url check with the nullable-aware variant.
do $$
declare
  v_con record;
begin
  if to_regclass('public.product_collections') is not null then
    for v_con in
      select conname
      from pg_constraint
      where conrelid = 'public.product_collections'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%cover_url%'
    loop
      execute format('alter table public.product_collections drop constraint if exists %I', v_con.conname);
    end loop;
    alter table public.product_collections
      add constraint product_collections_cover_url_check
      check (
        cover_url is null
        or (
          length(cover_url) <= 2048
          and cover_url ~ '^https://[^/]+\.supabase\.co/storage/v1/object/public/product-images/'
        )
      );
    grant delete on public.product_collections to authenticated;
    drop policy if exists "collection_delete" on public.product_collections;
    create policy "collection_delete" on public.product_collections
    for delete to authenticated
    using (exists (select 1 from public.admin_users where user_id = auth.uid()));
  end if;
end $$;

-- Supabase Storage requires admins to be able to SELECT the object row before
-- the Storage API can delete or replace it. Without this policy delete calls
-- succeed with HTTP 200 and an empty array, leaving orphaned files behind.
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute $policy$drop policy if exists "Admins can view product images" on storage.objects$policy$;
    execute $policy$create policy "Admins can view product images"
      on storage.objects
      for select
      to authenticated
      using (
        bucket_id = 'product-images'
        and exists (select 1 from public.admin_users au where au.user_id = auth.uid())
      )$policy$;
  end if;
end $$;

-- RLS already limits review deletion to admins; make sure the table grant
-- exists on environments created from migrations only.
grant delete on public.product_reviews to authenticated;

-- Return a structured result:
--   {deleted:true,...}                                  product deleted
--   {deleted:false,archived:true,reason:'order_history'} product has sales history
--   {deleted:false,archived:true,reason:'active_orders'} product is in unfinished orders
--   {deleted:false,archived:true,reason:'dependencies'} other FK prevents deletion
--   {deleted:false,reason:'not_found'}                  already deleted
drop function if exists public.delete_admin_product(text);
create function public.delete_admin_product(p_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_orders integer := 0;
  v_order_count integer := 0;
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;

  if p_id is null or btrim(p_id) = '' then
    raise exception 'Не указан идентификатор товара' using errcode = '22023';
  end if;

  -- Keep the same lock order as save_admin_product and checkout.
  perform id from public.product_variants where product_id = p_id order by id for update;
  perform id from public.products where id = p_id for update;
  if not found then
    return jsonb_build_object(
      'deleted', false,
      'archived', false,
      'reason', 'not_found',
      'order_count', 0,
      'active_orders', 0
    );
  end if;

  select count(*) into v_active_orders
  from amina_checkout.order_reservations r
  join public.orders o on o.id = r.order_id
  where r.product_id = p_id
    and o.status not in ('cancelled', 'delivered');

  select count(*) into v_order_count
  from public.order_items
  where product_id = p_id;

  if v_active_orders > 0 or v_order_count > 0 then
    update public.products
    set archived_at = coalesce(archived_at, now())
    where id = p_id;
    return jsonb_build_object(
      'deleted', false,
      'archived', true,
      'reason', case when v_active_orders > 0 then 'active_orders' else 'order_history' end,
      'order_count', v_order_count,
      'active_orders', v_active_orders
    );
  end if;

  begin
    -- Only catalog-side links are removed; orders, customers and sales history
    -- are never touched. A product without order lines has no verified reviews
    -- tied to sales, so legacy review rows are removed with the product.
    if to_regclass('public.shop_look_pins') is not null then
      delete from public.shop_look_pins where product_id = p_id;
    end if;
    if to_regclass('public.product_reviews') is not null then
      delete from public.product_reviews where product_id = p_id;
    end if;
    if to_regclass('public.product_collections') is not null then
      update public.product_collections
      set home_product_ids = array_remove(home_product_ids, p_id)
      where p_id = any(home_product_ids);
    end if;
    delete from public.product_variants where product_id = p_id;
    delete from public.products where id = p_id;

    return jsonb_build_object(
      'deleted', true,
      'archived', false,
      'reason', 'deleted',
      'order_count', v_order_count,
      'active_orders', v_active_orders
    );
  exception when foreign_key_violation then
    -- An unexpected FK reference still preserves data: archive instead of
    -- failing the admin action with a generic error.
    update public.products
    set archived_at = coalesce(archived_at, now())
    where id = p_id;
    return jsonb_build_object(
      'deleted', false,
      'archived', true,
      'reason', 'dependencies',
      'order_count', v_order_count,
      'active_orders', v_active_orders
    );
  end;
end $$;

revoke all on function public.delete_admin_product(text)
  from public, anon, authenticated, service_role;
grant execute on function public.delete_admin_product(text) to authenticated;

create or replace function public.delete_admin_product_collection(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cover_url text;
  v_detached integer := 0;
  v_moved_to_catalog integer := 0;
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;

  if p_id is null then
    raise exception 'Не указан идентификатор коллекции' using errcode = '22023';
  end if;

  select cover_url
  into v_cover_url
  from public.product_collections
  where id = p_id
  for update;

  if not found then
    return jsonb_build_object(
      'deleted', false,
      'detached_products', 0,
      'moved_to_catalog', 0,
      'removed_cover_url', null,
      'reason', 'not_found'
    );
  end if;

  perform 1 from public.products where collection_id = p_id for update;
  get diagnostics v_detached = row_count;

  update public.products
  set show_in_catalog = true,
      collection_id = null
  where collection_id = p_id
    and not show_on_home
    and not show_in_catalog;
  get diagnostics v_moved_to_catalog = row_count;

  update public.products
  set collection_id = null
  where collection_id = p_id;

  delete from public.product_collections where id = p_id;

  return jsonb_build_object(
    'deleted', true,
    'detached_products', v_detached,
    'moved_to_catalog', v_moved_to_catalog,
    'removed_cover_url', v_cover_url,
    'reason', 'deleted'
  );
end $$;

revoke all on function public.delete_admin_product_collection(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.delete_admin_product_collection(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
