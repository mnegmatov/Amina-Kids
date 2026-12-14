-- Apply after the atomic admin catalog migration.
begin;
create or replace function public.set_admin_variant_stock(
  p_product_id text, p_variant_id bigint, p_expected integer, p_stock integer
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists(select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  if p_expected is null or p_expected < 0 or p_stock is null or p_stock < 0 then
    raise exception 'Остаток должен быть неотрицательным целым числом' using errcode = '22023';
  end if;

  -- Match the lock order used by save_admin_product.
  perform id from public.product_variants where product_id = p_product_id order by id for update;
  perform id from public.products where id = p_product_id for update;
  update public.product_variants
  set stock_quantity = p_stock
  where id = p_variant_id and product_id = p_product_id and stock_quantity = p_expected;
  if not found then
    raise exception 'Остаток или вариант изменился' using errcode = '40001';
  end if;
  update public.products p
  set in_stock = exists(select 1 from public.product_variants v where v.product_id = p.id and v.stock_quantity > 0)
  where p.id = p_product_id;
end;
$$;
revoke all on function public.set_admin_variant_stock(text,bigint,integer,integer) from public, anon, authenticated;
grant execute on function public.set_admin_variant_stock(text,bigint,integer,integer) to authenticated;
notify pgrst,'reload schema';
commit;
