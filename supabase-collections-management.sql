-- Apply after supabase-product-collections.sql and supabase-home-collection-carousel.sql.
begin;

-- Allow collections without a cover image while preserving URL validation when set.
alter table public.product_collections alter column cover_url drop not null;

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.product_collections'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%cover_url%'
  loop
    execute format('alter table public.product_collections drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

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

-- Atomically detaches products (guaranteeing placement invariant) and deletes the collection
-- without touching products, product images, orders, or order history.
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
      'removed_cover_url', null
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
    'removed_cover_url', v_cover_url
  );
end $$;

revoke all on function public.delete_admin_product_collection(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.delete_admin_product_collection(uuid) to authenticated;

-- Checks all catalog/collection/look tables before removing a public object from Storage.
create or replace function public.is_storage_image_unused(p_url text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean text := btrim(coalesce(p_url, ''));
  v_used boolean := false;
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;

  if v_clean = '' then
    return false;
  end if;

  if exists (select 1 from public.product_collections where cover_url = v_clean) then
    return false;
  end if;

  if exists (
    select 1
    from public.products
    where exists (
         select 1
         from jsonb_array_elements_text(coalesce(images, '[]'::jsonb)) as p_img
         where p_img = v_clean
       )
       or exists (
         select 1
         from jsonb_array_elements(coalesce(catalog_details -> 'galleries', '[]'::jsonb)) as g
         cross join jsonb_array_elements_text(coalesce(g -> 'images', '[]'::jsonb)) as img
         where img = v_clean
       )
  ) then
    return false;
  end if;

  if to_regclass('public.shop_looks') is not null then
    execute 'select exists (select 1 from public.shop_looks where image_url = $1)'
      into v_used
      using v_clean;
    if v_used then
      return false;
    end if;
  end if;

  return true;
end $$;

revoke all on function public.is_storage_image_unused(text)
  from public, anon, authenticated, service_role;
grant execute on function public.is_storage_image_unused(text) to authenticated;

notify pgrst, 'reload schema';
commit;
