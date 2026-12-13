-- Apply after the atomic catalog and archive migrations, before the frontend.
begin;
create table if not exists public.product_collections (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  cover_url text not null check (length(cover_url) <= 2048 and cover_url ~ '^https://[^/]+\.supabase\.co/storage/v1/object/public/product-images/')
);
alter table public.product_collections enable row level security;
revoke all on public.product_collections from public, anon, authenticated;
grant select on public.product_collections to anon, authenticated;
grant insert, update on public.product_collections to authenticated;
drop policy if exists collection_read on public.product_collections;
create policy collection_read on public.product_collections
for select to anon, authenticated using (true);
drop policy if exists collection_insert on public.product_collections;
create policy collection_insert on public.product_collections for insert to authenticated
with check (exists (select 1 from public.admin_users where user_id = auth.uid()));
drop policy if exists collection_update on public.product_collections;
create policy collection_update on public.product_collections for update to authenticated
using (exists (select 1 from public.admin_users where user_id = auth.uid()))
with check (exists (select 1 from public.admin_users where user_id = auth.uid()));

-- Existing items keep their original storefront placement.
alter table public.products
  add column if not exists show_on_home boolean not null default true,
  add column if not exists show_in_catalog boolean not null default true,
  add column if not exists collection_id uuid references public.product_collections(id);
alter table public.products drop constraint if exists products_require_placement;
alter table public.products add constraint products_require_placement
  check (show_on_home or show_in_catalog or collection_id is not null);
create index if not exists products_collection_id_idx on public.products(collection_id) where collection_id is not null;

create or replace function public.save_admin_product_placement(
  p_id text, p_product jsonb, p_variants jsonb, p_expected_variants jsonb, p_create boolean
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_home boolean := coalesce((p_product ->> 'show_on_home')::boolean, false);
  v_catalog boolean := coalesce((p_product ->> 'show_in_catalog')::boolean, true);
  v_collection uuid := (p_product ->> 'collection_id')::uuid;
begin
  if auth.uid() is null or not exists(select 1 from public.admin_users where user_id=auth.uid()) then
    raise exception 'Недостаточно прав' using errcode='42501';
  end if;
  if not (v_home or v_catalog or v_collection is not null) then
    raise exception 'Выберите размещение товара' using errcode='22023';
  end if;
  perform public.save_admin_product(
    p_id, p_product - 'show_on_home' - 'show_in_catalog' - 'collection_id',
    p_variants, p_expected_variants, p_create
  );
  update public.products
  set show_on_home=v_home, show_in_catalog=v_catalog, collection_id=v_collection
  where id=p_id;
end $$;
revoke all on function public.save_admin_product_placement(text,jsonb,jsonb,jsonb,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.save_admin_product_placement(text,jsonb,jsonb,jsonb,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
