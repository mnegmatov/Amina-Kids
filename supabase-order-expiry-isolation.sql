-- Apply after supabase-store-upgrades.sql. Existing orders and reservations
-- are preserved. Missing SKUs still require manual catalog repair.
begin;

create or replace function amina_checkout.expire_pending_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select o.id from public.orders o
    where o.status = 'pending'
      and o.created_at < now() - interval '24 hours'
      and exists (select 1 from amina_checkout.order_reservations r where r.order_id = o.id and r.auto_expire)
      and not exists (
        select 1 from amina_checkout.order_reservations r
        where r.order_id = o.id and not exists (
          select 1 from public.product_variants v
          where (v.product_id, v.color_name, v.color_hex, v.size) = (r.product_id, r.color_name, r.color_hex, r.size)
        )
      )
    order by o.created_at, o.id
    for update skip locked
    limit 200
  loop
    begin
      update public.orders set status = 'cancelled' where id = v_id;
      v_count := v_count + 1;
    exception when invalid_parameter_value then
      -- A SKU can disappear after candidate selection. Roll back this order
      -- only and let the next cron run try it again after repair.
      raise warning 'Automatic cancellation skipped an order requiring inventory review';
    end;
  end loop;
  delete from amina_checkout.order_rate_limits where window_start < now() - interval '2 hours';
  return v_count;
end;
$$;

revoke all on function amina_checkout.expire_pending_orders() from public, anon, authenticated, service_role;
commit;
