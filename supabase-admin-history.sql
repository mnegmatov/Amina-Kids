-- Apply after the store, archive and catalog details migrations.
begin;

create table if not exists public.product_change_log (
  id bigint generated always as identity primary key,
  product_id text not null,
  actor_id uuid,
  happened_at timestamptz not null default clock_timestamp(),
  entity text not null check (entity in ('product', 'variant')),
  operation text not null check (operation in ('insert', 'update', 'delete', 'archive', 'restore')),
  variant_key jsonb,
  before_values jsonb,
  after_values jsonb
);
create index if not exists product_change_log_product_date_idx on public.product_change_log(product_id, happened_at desc, id desc);
alter table public.product_change_log enable row level security;
revoke all on public.product_change_log from public, anon, authenticated;
grant select on public.product_change_log to authenticated;
drop policy if exists "Admins read product change history" on public.product_change_log;
create policy "Admins read product change history" on public.product_change_log for select to authenticated
using (exists(select 1 from public.admin_users where user_id = (select auth.uid())));

create or replace function public.record_product_change()
returns trigger language plpgsql security definer
set search_path = ''
as $$
declare
  old_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  new_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  fields text[];
  field text;
  previous jsonb := '{}'::jsonb;
  next jsonb := '{}'::jsonb;
  operation text := lower(tg_op);
  variant jsonb;
  product text;
  actor uuid := auth.uid();
begin
  if actor is not null and not exists(select 1 from public.admin_users where user_id = actor) then
    actor := null;
  end if;
  if tg_table_name = 'products' then
    product := coalesce(new_row, old_row)->>'id';
    fields := array['name','category_id','subcategory','description','composition','care','price','old_price',
      'discount','gender','age_group','images','archived_at','show_on_home','show_in_catalog','collection_id','is_new','is_hit'];
    -- Copy known catalog metadata only.
    if old_row is not null then
      old_row := old_row || jsonb_build_object('catalog_details', (
        select coalesce(jsonb_object_agg(key,value), '{}'::jsonb)
        from jsonb_each(coalesce(nullif(old_row->'catalog_details','null'::jsonb), '{}'::jsonb))
        where key in ('country','packageContents','ageBands','sizeAges','galleries','defaultColor')
      ));
    end if;
    if new_row is not null then
      new_row := new_row || jsonb_build_object('catalog_details', (
        select coalesce(jsonb_object_agg(key,value), '{}'::jsonb)
        from jsonb_each(coalesce(nullif(new_row->'catalog_details','null'::jsonb), '{}'::jsonb))
        where key in ('country','packageContents','ageBands','sizeAges','galleries','defaultColor')
      ));
    end if;
    fields := fields || array['catalog_details'];
    if tg_op = 'UPDATE' then
      if old_row->>'archived_at' is null and new_row->>'archived_at' is not null then operation := 'archive';
      elsif old_row->>'archived_at' is not null and new_row->>'archived_at' is null then operation := 'restore';
      end if;
    end if;
  else
    product := coalesce(new_row, old_row)->>'product_id';
    fields := array['color_name','color_hex','size','stock_quantity'];
    variant := jsonb_build_object('color_name', coalesce(new_row, old_row)->>'color_name',
      'size', coalesce(new_row, old_row)->>'size');
  end if;
  foreach field in array fields loop
    if old_row->field is distinct from new_row->field then
      if old_row is not null then previous := previous || jsonb_build_object(field, old_row->field); end if;
      if new_row is not null then next := next || jsonb_build_object(field, new_row->field); end if;
    end if;
  end loop;
  if previous <> '{}'::jsonb or next <> '{}'::jsonb then
    insert into public.product_change_log(product_id, actor_id, entity, operation, variant_key, before_values, after_values)
    values (product, actor, case when tg_table_name = 'products' then 'product' else 'variant' end,
      operation, variant, nullif(previous, '{}'::jsonb), nullif(next, '{}'::jsonb));
  end if;
  return null;
end
$$;
revoke all on function public.record_product_change() from public, anon, authenticated;
drop trigger if exists product_change_log_product on public.products;
create trigger product_change_log_product after insert or update or delete on public.products
for each row execute function public.record_product_change();
drop trigger if exists product_change_log_variant on public.product_variants;
create trigger product_change_log_variant after insert or update or delete on public.product_variants
for each row execute function public.record_product_change();

create or replace function public.get_admin_sales_history(
  p_from date, p_to date, p_product text default '', p_color text default '', p_size text default '',
  p_page integer default 0
)
returns jsonb language plpgsql stable security definer
set search_path = ''
as $$
declare
  result jsonb;
  filtered boolean := coalesce(p_product, '') <> '' or coalesce(p_color, '') <> '' or coalesce(p_size, '') <> '';
begin
  if auth.uid() is null or not exists(select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366
    or p_page is null or p_page not between 0 and 10000
    or greatest(length(p_product),length(p_color),length(p_size)) > 150 then
    raise exception 'Проверьте даты и фильтры отчёта' using errcode = '22023';
  end if;
  with orders_in_range as (
    select id, created_at, status, promo_code, total_amount
    from public.orders
    where created_at >= (p_from::timestamp at time zone 'Asia/Dushanbe')
      and created_at < ((p_to + 1)::timestamp at time zone 'Asia/Dushanbe')
  ), matching_items as (
    select oi.order_id, oi.product_id, oi.product_name, oi.color_name, oi.size, oi.quantity, oi.unit_price, oi.total_price
    from public.order_items oi join orders_in_range o on o.id = oi.order_id
    where strpos(lower(coalesce(oi.product_name, '')), lower(coalesce(p_product, ''))) > 0
       or strpos(lower(coalesce(oi.product_id, '')), lower(coalesce(p_product, ''))) > 0
  ), scoped_items as (
    select * from matching_items
    where strpos(lower(coalesce(color_name, '')), lower(coalesce(p_color, ''))) > 0
      and (coalesce(p_size, '') = '' or lower(size) = lower(p_size))
  ), scoped_orders as (
    select * from orders_in_range o
    where not filtered or exists(select 1 from scoped_items s where s.order_id = o.id)
  ), delivered as (
    select * from scoped_orders where status = 'delivered'
  ), delivered_items as (
    select s.* from scoped_items s join delivered d on d.id = s.order_id
  ), popular as (
    select product_id, max(product_name) as product_name, sum(quantity) as quantity
    from delivered_items group by product_id order by quantity desc, product_id limit 8
  ), promos as (
    select promo_code, count(*) as uses from delivered
    where coalesce(promo_code, '') <> '' group by promo_code order by uses desc, promo_code limit 8
  ), page_orders as (
    select * from delivered order by created_at desc, id desc limit 25 offset (p_page * 25)
  )
  select jsonb_build_object(
    'orderedTotal', coalesce((select sum(total_amount) from scoped_orders where status <> 'cancelled'), 0),
    'completedCount', (select count(*) from delivered),
    'revenue', coalesce((select sum(total_amount) from delivered), 0),
    'averageOrder', coalesce((select avg(total_amount) from delivered), 0),
    'quantity', coalesce((select sum(quantity) from delivered_items), 0),
    'itemsTotal', coalesce((select sum(total_price) from delivered_items), 0),
    'popular', coalesce((select jsonb_agg(to_jsonb(p) order by p.quantity desc, p.product_id) from popular p), '[]'::jsonb),
    'promos', coalesce((select jsonb_agg(to_jsonb(p) order by p.uses desc, p.promo_code) from promos p), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('items', coalesce((
      select jsonb_agg(to_jsonb(i) - 'order_id' order by i.product_name, i.color_name, i.size)
      from delivered_items i where i.order_id = o.id
    ), '[]'::jsonb)) order by o.created_at desc, o.id desc) from page_orders o), '[]'::jsonb)
  ) into result;
  return result;
end
$$;
revoke all on function public.get_admin_sales_history(date,date,text,text,text,integer) from public, anon, authenticated;
grant execute on function public.get_admin_sales_history(date,date,text,text,text,integer) to authenticated;
notify pgrst,'reload schema';
commit;
