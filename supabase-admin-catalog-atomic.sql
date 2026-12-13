-- Apply after store upgrades. Existing products and SKU identities are retained.
begin;
create or replace function public.save_admin_product(
  p_id text, p_product jsonb, p_variants jsonb, p_expected_variants jsonb, p_create boolean
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_current jsonb;
  v_expected jsonb;
  v_variant record;
begin
  if auth.uid() is null or not exists(select 1 from public.admin_users where user_id=auth.uid()) then
    raise exception 'Недостаточно прав' using errcode='42501';
  end if;
  if p_id is null or btrim(p_id)='' or p_create is null or jsonb_typeof(p_product) is distinct from 'object'
    or jsonb_typeof(p_variants) is distinct from 'array' or jsonb_array_length(p_variants) not between 1 and 200 then
    raise exception 'Некорректные данные товара' using errcode='22023';
  end if;
  -- Same lock order as checkout and cancellation.
  perform id from public.product_variants where product_id=p_id order by id for update;
  select * into v_product from public.products where id=p_id for update;
  if p_create then
    if found then raise exception 'Товар уже существует' using errcode='23505'; end if;
  else
    if not found then raise exception 'Товар не найден' using errcode='22023'; end if;
    if jsonb_typeof(p_expected_variants) is distinct from 'array' then
      raise exception 'Загрузите варианты товара заново' using errcode='40001';
    end if;
    select coalesce(jsonb_agg(jsonb_build_array(id,color_name,color_hex,size,stock_quantity) order by id),'[]')
    into v_current from public.product_variants where product_id=p_id;
    select coalesce(jsonb_agg(jsonb_build_array(id,color_name,color_hex,size,stock_quantity) order by id),'[]')
    into v_expected from jsonb_to_recordset(p_expected_variants)
      as x(id bigint,color_name text,color_hex text,size text,stock_quantity integer);
    if v_current is distinct from v_expected then
      raise exception 'Остатки изменились. Откройте товар заново.' using errcode='40001';
    end if;
  end if;
  if exists(select 1 from jsonb_to_recordset(p_variants) as v(color_name text,color_hex text,size text,stock_quantity integer)
    where color_name is null or btrim(color_name)='' or color_hex is null or size is null or btrim(size)='' or stock_quantity is null or stock_quantity<0)
    or exists(select 1 from jsonb_to_recordset(p_variants) as v(color_name text,color_hex text,size text)
      group by color_name,color_hex,size having count(*)>1) then
    raise exception 'Проверьте варианты и остатки' using errcode='22023';
  end if;
  if exists(
    select 1 from amina_checkout.order_reservations r join public.orders o on o.id=r.order_id
    where r.product_id=p_id and o.status not in ('cancelled','delivered')
    and not exists(select 1 from jsonb_to_recordset(p_variants) as v(color_name text,color_hex text,size text)
      where (v.color_name,v.color_hex,v.size)=(r.color_name,r.color_hex,r.size))
  ) then
    raise exception 'Вариант зарезервирован заказом. Завершите или отмените заказ перед удалением варианта.' using errcode='22023';
  end if;
  v_product := jsonb_populate_record(v_product, p_product - 'id' - 'created_at' - 'updated_at');
  if v_product.name is null or btrim(v_product.name)='' or v_product.price is null or v_product.price<0 then
    raise exception 'Проверьте название и цену' using errcode='22023';
  end if;
  select bool_or(stock_quantity>0) into v_product.in_stock
  from jsonb_to_recordset(p_variants) as x(stock_quantity integer);
  if p_create then
    insert into public.products(id,name,category_id,subcategory,price,old_price,discount,rating,reviews_count,is_new,is_hit,in_stock,description,composition,care,gender,age_group,images)
    values(p_id,v_product.name,v_product.category_id,v_product.subcategory,v_product.price,v_product.old_price,v_product.discount,
      v_product.rating,v_product.reviews_count,v_product.is_new,v_product.is_hit,v_product.in_stock,v_product.description,
      v_product.composition,v_product.care,v_product.gender,v_product.age_group,v_product.images);
  else
    update public.products set name=v_product.name,category_id=v_product.category_id,subcategory=v_product.subcategory,
      price=v_product.price,old_price=v_product.old_price,discount=v_product.discount,rating=v_product.rating,reviews_count=v_product.reviews_count,
      is_new=v_product.is_new,is_hit=v_product.is_hit,in_stock=v_product.in_stock,description=v_product.description,
      composition=v_product.composition,care=v_product.care,gender=v_product.gender,age_group=v_product.age_group,images=v_product.images where id=p_id;
  end if;
  for v_variant in select * from jsonb_to_recordset(p_variants) as v(color_name text,color_hex text,size text,stock_quantity integer) loop
    update public.product_variants set stock_quantity=v_variant.stock_quantity
      where product_id=p_id and (color_name,color_hex,size)=(v_variant.color_name,v_variant.color_hex,v_variant.size);
    if not found then
      insert into public.product_variants(product_id,color_name,color_hex,size,stock_quantity)
      values(p_id,v_variant.color_name,v_variant.color_hex,v_variant.size,v_variant.stock_quantity);
    end if;
  end loop;
  delete from public.product_variants pv where product_id=p_id and not exists(
    select 1 from jsonb_to_recordset(p_variants) as v(color_name text,color_hex text,size text)
    where (pv.color_name,pv.color_hex,pv.size)=(v.color_name,v.color_hex,v.size));
end $$;

create or replace function public.delete_admin_product(p_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists(select 1 from public.admin_users where user_id=auth.uid()) then
    raise exception 'Недостаточно прав' using errcode='42501';
  end if;
  perform id from public.product_variants where product_id=p_id order by id for update;
  perform id from public.products where id=p_id for update;
  if exists(select 1 from amina_checkout.order_reservations r join public.orders o on o.id=r.order_id
    where r.product_id=p_id and o.status not in ('cancelled','delivered')) then
    raise exception 'У товара есть незавершённые заказы' using errcode='22023';
  end if;
  delete from public.product_variants where product_id=p_id;
  delete from public.products where id=p_id;
end $$;
revoke all on function public.save_admin_product(text,jsonb,jsonb,jsonb,boolean),public.delete_admin_product(text) from public,anon,authenticated,service_role;
grant execute on function public.save_admin_product(text,jsonb,jsonb,jsonb,boolean),public.delete_admin_product(text) to authenticated;
notify pgrst,'reload schema';
commit;
