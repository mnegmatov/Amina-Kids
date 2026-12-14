-- Apply after supabase-product-collections.sql.
begin;
alter table public.products add column if not exists catalog_details jsonb not null default '{}'::jsonb;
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
  if p_product ? 'catalog_details' and
     (jsonb_typeof(p_product -> 'catalog_details') is distinct from 'object'
      or octet_length((p_product -> 'catalog_details')::text) > 32768) then
    raise exception 'Некорректные параметры товара' using errcode='22023';
  end if;
  perform public.save_admin_product(
    p_id, p_product - 'show_on_home' - 'show_in_catalog' - 'collection_id' - 'catalog_details',
    p_variants, p_expected_variants, p_create
  );
  update public.products
  set show_on_home=v_home, show_in_catalog=v_catalog, collection_id=v_collection,
      catalog_details=coalesce(p_product -> 'catalog_details', catalog_details)
  where id=p_id;
end $$;
revoke all on function public.save_admin_product_placement(text,jsonb,jsonb,jsonb,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.save_admin_product_placement(text,jsonb,jsonb,jsonb,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
