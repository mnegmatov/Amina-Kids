-- Apply after checkout retries and staff migrations. Existing orders keep an unknown delivery date.
begin;
alter table public.orders add column if not exists delivered_at timestamptz;
create or replace function amina_checkout.mark_delivery() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'delivered' then new.delivered_at := null;
  elsif tg_op = 'INSERT' or old.status is distinct from new.status then new.delivered_at := now();
  else new.delivered_at := old.delivered_at;
  end if;
  return new;
end $$;
create or replace trigger mark_delivery before insert or update on public.orders
for each row execute function amina_checkout.mark_delivery();

-- Invoker rights preserve orders SELECT policies.
create or replace function public.admin_order_summary() returns jsonb
language sql stable security invoker
set search_path = ''
as $$
with d as (select (now() at time zone 'Asia/Dushanbe')::date today),
o as (select id,customer_id,status,total_amount,created_at,
 (created_at at time zone 'Asia/Dushanbe')::date placed,
 (delivered_at at time zone 'Asia/Dushanbe')::date received from public.orders),
buyers as (select customer_id,count(*) purchases from o
 where status='delivered' and customer_id is not null group by customer_id),
variants as (select i.size,i.color_name,sum(i.quantity) units from public.order_items i
 join o on o.id=i.order_id and o.status='delivered' group by i.size,i.color_name),
days as (select today - i as day from d,generate_series(0,13) i),
trend as (select day,coalesce(sum(total_amount),0) amount from days
 left join o on placed=day and status='delivered' group by day)
select jsonb_build_object(
 'buyers',(select count(*) from buyers),
 'repeatBuyers',(select count(*) from buyers where purchases>1),
 'sizes',(select coalesce(jsonb_agg(s),'[]') from (
   select size as label,sum(units) as units from variants where nullif(size,'') is not null
   group by size order by sum(units) desc,size limit 5) s),
 'colors',(select coalesce(jsonb_agg(c),'[]') from (
   select color_name as label,sum(units) as units from variants where nullif(color_name,'') is not null
   group by color_name order by sum(units) desc,color_name limit 5) c),
 'totalOrders',count(*),'pendingOrders',count(*) filter(where status='pending'),
 'completedOrders',count(*) filter(where status='delivered'),
 'cancelledOrders',count(*) filter(where status='cancelled'),
 'orderedTotal',coalesce(sum(total_amount) filter(where status<>'cancelled'),0),
 'averageOrderValue',coalesce(avg(total_amount) filter(where status='delivered'),0),
 'revenueToday',coalesce(sum(total_amount) filter(where status='delivered' and placed=today),0),
 'revenueThisMonth',coalesce(sum(total_amount) filter(where status='delivered' and date_trunc('month',placed)=date_trunc('month',today)),0),
 'deliveredToday',coalesce(sum(total_amount) filter(where status='delivered' and received=today),0),
 'dailyRevenue',(select jsonb_agg(jsonb_build_object('dateKey',day,'amount',amount) order by day) from trend),
 'recentOrders',(select coalesce(jsonb_agg(r),'[]') from (
 select id,full_name,phone,city,delivery_method,status,total_amount,created_at from public.orders
 order by (status='pending') desc,created_at desc,id desc limit 5) r))
from o cross join d
$$;
revoke all on function public.admin_order_summary() from public,anon;
grant execute on function public.admin_order_summary() to authenticated;

create table if not exists amina_checkout.tracking_links (
 order_id uuid primary key references public.orders(id) on delete cascade,
 token uuid unique not null default gen_random_uuid(),
 expires_at timestamptz not null default now()+interval '60 days',
 revoked_at timestamptz
);
revoke all on amina_checkout.tracking_links from public,anon,authenticated;

create or replace function public.issue_tracking_link(p_order uuid,p_request uuid) returns uuid
language plpgsql security definer
set search_path = ''
as $$
begin
 if not exists(select from amina_checkout.order_requests where request_id=p_request and order_id=p_order)
 then return null; end if;
 insert into amina_checkout.tracking_links(order_id) values(p_order) on conflict do nothing;
 return (select token from amina_checkout.tracking_links where order_id=p_order and revoked_at is null and expires_at>now());
end $$;
revoke all on function public.issue_tracking_link(uuid,uuid) from public,anon,authenticated;
grant execute on function public.issue_tracking_link(uuid,uuid) to service_role;

create or replace function public.track_purchase(p_token uuid) returns jsonb
language sql security definer stable
set search_path = ''
as $$
 select jsonb_build_object('number',left(o.id::text,8),'status',o.status,'method',o.delivery_method,
 'total',o.total_amount,'discount',o.discount_amount,'delivery',o.delivery_amount,'created',o.created_at,
 'items',(select coalesce(jsonb_agg(jsonb_build_object('name',i.product_name,'color',i.color_name,
 'size',i.size,'quantity',i.quantity,'total',i.total_price) order by i.product_name,i.color_name,i.size),'[]') from public.order_items i where i.order_id=o.id))
 from amina_checkout.tracking_links l join public.orders o on o.id=l.order_id
 where l.token=p_token and l.revoked_at is null and l.expires_at>now()
$$;
revoke all on function public.track_purchase(uuid) from public;
grant execute on function public.track_purchase(uuid) to anon,authenticated;
-- Owners and managers can resend or invalidate a lost link, including older orders.
create or replace function public.manage_tracking_link(p_order uuid, p_revoke boolean) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare result uuid;
begin
  if not amina_staff.has_access('catalog') then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  if p_revoke then
    update amina_checkout.tracking_links set revoked_at=now() where order_id=p_order;
    return null;
  end if;
  insert into amina_checkout.tracking_links(order_id) values(p_order)
  on conflict (order_id) do update set token=excluded.token,
    expires_at=excluded.expires_at, revoked_at=null
  returning token into result;
  return result;
end $$;
revoke all on function public.manage_tracking_link(uuid,boolean) from public,anon;
grant execute on function public.manage_tracking_link(uuid,boolean) to authenticated;
commit;
