begin;

create schema if not exists amina_staff;
revoke all on schema amina_staff from public, anon, authenticated;
grant usage on schema amina_staff to authenticated;

create table amina_staff.profiles (
  user_id uuid primary key,
  display_name text not null check (length(btrim(display_name)) between 1 and 100),
  email text not null,
  role text not null check (role in ('owner', 'manager', 'seller')),
  blocked_at timestamptz,
  valid_after timestamptz not null default '-infinity',
  created_at timestamptz not null default now()
);
create unique index staff_email_idx on amina_staff.profiles(lower(email)) where role <> 'owner';
alter table amina_staff.profiles enable row level security;

-- A single existing administrator keeps ownership. An empty preview can bootstrap
-- a real owner through admin_users before applying the migration.
do $$
begin
  if (select count(*) from public.admin_users) > 1 then
    raise exception 'Identify the owner before applying the staff migration';
  end if;
end $$;

insert into amina_staff.profiles(user_id, display_name, email, role)
select a.user_id, coalesce(nullif(left(btrim(u.raw_user_meta_data->>'name'), 100), ''), 'Владелец'),
  coalesce(u.email, ''), 'owner'
from public.admin_users a join auth.users u on u.id = a.user_id;

create function amina_staff.has_access(p_permission text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from amina_staff.profiles p
    where p.user_id = auth.uid() and p.blocked_at is null
      and case p_permission
        when 'staff' then p.role = 'owner' and auth.jwt()->>'aal' = 'aal2'
        when 'owner' then p.role = 'owner'
        when 'catalog' then p.role in ('owner', 'manager')
        when 'orders' then p.role in ('owner', 'manager', 'seller')
        else false end
      and (
        (p.role = 'owner' and p_permission <> 'staff' and not exists (
          select 1 from auth.mfa_factors f where f.user_id = p.user_id and f.status = 'verified'
        ))
        or (
          auth.jwt()->>'aal' = 'aal2'
          and exists (
            select 1 from auth.mfa_factors f
            where f.user_id = p.user_id and f.status = 'verified' and f.factor_type = 'totp'
          )
          and exists (
            select 1 from auth.sessions s
            where s.id::text = auth.jwt()->>'session_id' and s.user_id = p.user_id
              and s.created_at >= p.valid_after
          )
        )
      )
  );
$$;
revoke all on function amina_staff.has_access(text) from public, anon, authenticated;
grant execute on function amina_staff.has_access(text) to authenticated;

-- Old policies that use admin_users continue to apply only to catalog administrators
-- with an active session. Sellers have explicit order policies below.
create policy staff_admin_membership on public.admin_users as restrictive
for select to authenticated using (amina_staff.has_access('catalog'));

create policy staff_order_read on public.orders for select to authenticated
using (amina_staff.has_access('orders'));
create policy staff_order_status on public.orders for update to authenticated
using (amina_staff.has_access('orders')) with check (amina_staff.has_access('orders'));
create policy staff_order_items_read on public.order_items for select to authenticated
using (amina_staff.has_access('orders'));
create policy staff_require_order_read on public.orders as restrictive for select to authenticated
using (amina_staff.has_access('orders'));
create policy staff_require_order_write on public.orders as restrictive for update to authenticated
using (amina_staff.has_access('orders')) with check (amina_staff.has_access('orders'));
create policy staff_require_order_items on public.order_items as restrictive for select to authenticated
using (amina_staff.has_access('orders'));
revoke insert, update, delete, truncate, references, trigger on public.orders, public.order_items from public, anon, authenticated;
grant select on public.orders, public.order_items to authenticated;
grant update (status) on public.orders to authenticated;

-- Protect direct admin writes even where an installation retained an older permissive policy.
do $$
declare name text;
begin
  foreach name in array array['products', 'product_variants', 'product_collections', 'shop_looks', 'shop_look_pins', 'promo_codes', 'product_reviews'] loop
    execute format('revoke truncate, references, trigger on public.%I from public, anon, authenticated', name);
    if name <> 'product_reviews' then
      execute format('create policy staff_insert on public.%I as restrictive for insert to authenticated with check (amina_staff.has_access(''catalog''))', name);
    end if;
    execute format('create policy staff_update on public.%I as restrictive for update to authenticated using (amina_staff.has_access(''catalog'')) with check (amina_staff.has_access(''catalog''))', name);
    execute format('create policy staff_delete on public.%I as restrictive for delete to authenticated using (amina_staff.has_access(''catalog''))', name);
  end loop;
end $$;

create policy staff_read_promo on public.promo_codes as restrictive for select to authenticated
using (amina_staff.has_access('catalog'));
create policy staff_read_product_history on public.product_change_log as restrictive for select to authenticated
using (amina_staff.has_access('catalog'));
create policy staff_review_read on public.product_reviews as restrictive for select to authenticated
using (status = 'approved' or amina_staff.has_access('catalog'));

do $$
begin
  if to_regclass('storage.objects') is not null then
    execute $q$create policy staff_image_insert on storage.objects as restrictive for insert to authenticated
      with check (bucket_id <> 'product-images' or amina_staff.has_access('catalog'))$q$;
    execute $q$create policy staff_image_update on storage.objects as restrictive for update to authenticated
      using (bucket_id <> 'product-images' or amina_staff.has_access('catalog'))
      with check (bucket_id <> 'product-images' or amina_staff.has_access('catalog'))$q$;
    execute $q$create policy staff_image_delete on storage.objects as restrictive for delete to authenticated
      using (bucket_id <> 'product-images' or amina_staff.has_access('catalog'))$q$;
  end if;
end $$;

-- Existing SECURITY DEFINER bodies are retained in a non-exposed schema. The
-- public entry points retain exact parameter names and defaults for PostgREST.
do $$
declare
  spec text;
  fn regprocedure;
  info record;
  forwarded text;
  body text;
begin
  foreach spec in array array[
    'save_admin_product(text,jsonb,jsonb,jsonb,boolean)',
    'save_admin_product_placement(text,jsonb,jsonb,jsonb,boolean)',
    'delete_admin_product(text)', 'set_admin_product_archived(text,boolean)',
    'set_admin_variant_stock(text,bigint,integer,integer)',
    'delete_admin_product_collection(uuid)',
    'save_admin_shop_look(uuid,jsonb,jsonb)', 'set_active_shop_look(uuid)',
    'set_admin_shop_look_published(uuid,boolean)', 'delete_admin_shop_look(uuid)',
    'is_storage_image_unused(text)', 'issue_review_invite(uuid)',
    'get_admin_sales_history(date,date,text,text,text,integer)'
  ] loop
    fn := to_regprocedure('public.' || spec);
    if fn is null then raise exception 'Required RPC is missing: %', spec; end if;
    select proname, pronargs, proretset, pg_get_function_arguments(oid) args,
      pg_get_function_result(oid) output, oidvectortypes(proargtypes) types
    into info from pg_proc where oid = fn;
    if info.proretset then raise exception 'Unsupported RPC shape: %', spec; end if;
    select string_agg('$' || n, ', ' order by n) into forwarded from generate_series(1, info.pronargs) as n;
    execute format('alter function public.%s set schema amina_staff', spec);
    execute format('revoke all on function amina_staff.%s from public, anon, authenticated, service_role', spec);
    body := format(
      'begin if not amina_staff.has_access(''catalog'') then raise exception ''Недостаточно прав'' using errcode = ''42501''; end if; %s amina_staff.%I(%s); end',
      case when info.output = 'void' then 'perform' else 'return' end, info.proname, forwarded
    );
    execute format('create function public.%I(%s) returns %s language plpgsql security definer set search_path = '''' as %L',
      info.proname, info.args, info.output, body);
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', spec);
    execute format('grant execute on function public.%s to authenticated', spec);
  end loop;
end $$;

create table amina_staff.activity (
  id bigint generated always as identity primary key,
  entity text not null,
  record_id text not null,
  actor_id uuid,
  actor_name text,
  happened_at timestamptz not null default clock_timestamp(),
  operation text not null,
  before_values jsonb,
  after_values jsonb
);
create index staff_activity_record_idx on amina_staff.activity(entity, record_id, happened_at desc, id desc);
create index staff_activity_actor_idx on amina_staff.activity(actor_id, happened_at desc, id desc);
alter table amina_staff.activity enable row level security;
alter table public.product_change_log add column actor_name text;
revoke insert, update, delete, truncate, references, trigger on public.product_change_log from public, anon, authenticated;

create function amina_staff.record_activity()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  b jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  a jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  old_values jsonb;
  new_values jsonb;
  fields text[];
  who text;
  actor uuid := auth.uid();
begin
  select display_name into who from amina_staff.profiles where user_id = actor;
  if who is null then actor := null; end if;
  if tg_table_name = 'product_change_log' then
    new.actor_id := coalesce(actor, new.actor_id);
    new.actor_name := coalesce(who, (select display_name from amina_staff.profiles where user_id = new.actor_id));
    return new;
  end if;

  fields := case tg_table_name
    when 'orders' then array['status','delivery_method','payment_method','subtotal','discount_amount','delivery_amount','total_amount','promo_code','city']
    when 'promo_codes' then array['code','discount_percentage','fixed_amount','minimum_subtotal','expires_at','is_active','usage_limit','usage_count']
    when 'product_collections' then array['name','cover_url','home_visible','home_title','home_product_ids']
    when 'shop_looks' then array['title','image_url','is_published','is_active']
    when 'product_reviews' then array['product_id','rating','status']
    else array[]::text[] end;
  select jsonb_object_agg(k,b->k) filter (where b ? k),
         jsonb_object_agg(k,a->k) filter (where a ? k)
    into old_values,new_values from unnest(fields) f(k) where b->k is distinct from a->k;
  -- Track that contact details changed without copying customer phone, name or address into the journal.
  if tg_table_name = 'orders' and tg_op = 'UPDATE' and
    (b->'phone' is distinct from a->'phone' or b->'full_name' is distinct from a->'full_name'
     or b->'address' is distinct from a->'address' or b->'comment' is distinct from a->'comment') then
    old_values := coalesce(old_values, '{}'::jsonb) || '{"customer_details":"скрыто"}';
    new_values := coalesce(new_values, '{}'::jsonb) || '{"customer_details":"изменены"}';
  end if;
  if tg_table_name = 'promo_codes' and b->>'assigned_phone' is distinct from a->>'assigned_phone' then
    old_values := coalesce(old_values, '{}'::jsonb) || jsonb_build_object('assigned_phone', case when b->>'assigned_phone' is not null then 'скрыто' end);
    new_values := coalesce(new_values, '{}'::jsonb) || jsonb_build_object('assigned_phone', case when a->>'assigned_phone' is not null then 'назначен' end);
  end if;
  if tg_op <> 'UPDATE' or old_values is not null or new_values is not null then
    insert into amina_staff.activity(entity,record_id,actor_id,actor_name,operation,before_values,after_values)
    values(tg_table_name,coalesce(a,b)->>'id',actor,who,lower(tg_op),old_values,new_values);
  end if;
  return null;
end $$;
revoke all on function amina_staff.record_activity() from public, anon, authenticated;
create trigger staff_product_actor before insert on public.product_change_log
for each row execute function amina_staff.record_activity();

do $$
declare name text;
begin
  foreach name in array array['orders','promo_codes','product_collections','shop_looks','product_reviews'] loop
    execute format('create trigger staff_activity after insert or update or delete on public.%I for each row execute function amina_staff.record_activity()', name);
  end loop;
end $$;

create view amina_staff.journal as
select 'activity:' || id as id, entity, record_id, actor_id, actor_name, happened_at, operation, before_values, after_values
from amina_staff.activity
union all
select 'product:' || id, case when entity = 'variant' then 'product_variants' else 'products' end,
  product_id, actor_id, actor_name, happened_at, operation, before_values, after_values
from public.product_change_log;

create function public.get_staff_session()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('role',p.role,'display_name',p.display_name,
    'allowed',amina_staff.has_access('orders'),'can_manage_staff',amina_staff.has_access('staff'))
  from amina_staff.profiles p where p.user_id = auth.uid() and p.blocked_at is null;
$$;

create function public.list_staff()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not amina_staff.has_access('staff') then raise exception 'Недостаточно прав' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(p) - 'valid_after' order by p.role = 'owner' desc,p.display_name,p.user_id), '[]'::jsonb)
    from amina_staff.profiles p);
end $$;

create function public.register_staff(p_user uuid,p_name text,p_email text,p_role text,p_actor uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare owner_name text;
begin
  select display_name into owner_name from amina_staff.profiles where user_id=p_actor and role='owner' and blocked_at is null;
  if owner_name is null or p_role not in ('manager','seller') or
     not exists(select 1 from auth.users where id=p_user and lower(email)=lower(p_email)) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  insert into amina_staff.profiles(user_id,display_name,email,role)
  values(p_user,btrim(p_name),lower(p_email),p_role);
  if p_role='manager' then insert into public.admin_users(user_id) values(p_user) on conflict do nothing; end if;
  insert into amina_staff.activity(entity,record_id,actor_id,actor_name,operation,after_values)
  values('staff',p_user::text,p_actor,owner_name,'insert',jsonb_build_object('display_name',btrim(p_name),'role',p_role));
end $$;

create function public.update_staff(p_user uuid,p_name text,p_role text,p_blocked boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  former amina_staff.profiles%rowtype;
  next_name text;
  next_role text;
  next_blocked boolean;
begin
  if not amina_staff.has_access('staff') or (p_role is not null and p_role not in ('manager','seller')) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  select * into former from amina_staff.profiles where user_id=p_user and role<>'owner' for update;
  if not found then raise exception 'Сотрудник не найден' using errcode = '22023'; end if;
  next_name := coalesce(btrim(p_name), former.display_name);
  next_role := coalesce(p_role, former.role);
  next_blocked := coalesce(p_blocked, former.blocked_at is not null);
  update amina_staff.profiles set display_name=next_name, role=next_role,
    blocked_at=case when next_blocked then coalesce(former.blocked_at,clock_timestamp()) end,
    valid_after=case when (former.blocked_at is not null) <> next_blocked then clock_timestamp() else former.valid_after end
  where user_id=p_user;
  if next_role='manager' and not next_blocked then
    insert into public.admin_users(user_id) values(p_user) on conflict do nothing;
  else
    delete from public.admin_users where user_id=p_user;
  end if;
  insert into amina_staff.activity(entity,record_id,actor_id,actor_name,operation,before_values,after_values)
  values('staff',p_user::text,auth.uid(),(select display_name from amina_staff.profiles where user_id=auth.uid()),'update',
    jsonb_build_object('display_name',former.display_name,'role',former.role,'blocked',former.blocked_at is not null),
    jsonb_build_object('display_name',next_name,'role',next_role,'blocked',next_blocked));
end $$;

create function public.record_staff_password_link(p_user uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not amina_staff.has_access('staff') or not exists(
    select 1 from amina_staff.profiles where user_id=p_user and role<>'owner' and blocked_at is null
  ) then raise exception 'Недостаточно прав' using errcode = '42501'; end if;
  insert into amina_staff.activity(entity,record_id,actor_id,actor_name,operation)
  values('staff',p_user::text,auth.uid(),(select display_name from amina_staff.profiles where user_id=auth.uid()),'password_link');
end $$;

create function public.get_staff_journal(
  p_actor uuid default null, p_from timestamptz default null, p_to timestamptz default null,
  p_product text default null, p_order text default null, p_operation text default null, p_offset integer default 0
)
returns setof amina_staff.journal language plpgsql stable security definer set search_path = ''
as $$
begin
  if not amina_staff.has_access('staff') then raise exception 'Недостаточно прав' using errcode = '42501'; end if;
  return query select j.* from amina_staff.journal j
  where (p_actor is null or j.actor_id=p_actor)
    and (p_from is null or j.happened_at>=p_from) and (p_to is null or j.happened_at<p_to)
    and (p_product is null or j.entity in ('products','product_variants') and j.record_id=p_product)
    and (p_order is null or j.entity='orders' and j.record_id=p_order)
    and (p_operation is null or j.operation=p_operation)
  order by j.happened_at desc,j.id desc limit 31 offset greatest(0,p_offset);
end $$;

create function public.get_record_staff_history(p_entity text,p_id text,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  if not ((p_entity='products' and amina_staff.has_access('catalog')) or
          (p_entity='orders' and amina_staff.has_access('orders'))) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'creator',(select to_jsonb(j) from amina_staff.journal j where j.entity=p_entity and j.record_id=p_id and j.operation='insert' order by j.happened_at,j.id limit 1),
    'last_change',(select to_jsonb(j) from amina_staff.journal j where (j.entity=p_entity or p_entity='products' and j.entity='product_variants') and j.record_id=p_id
      and (j.operation<>'insert' or j.entity='product_variants') order by j.happened_at desc,j.id desc limit 1),
    'rows',(select coalesce(jsonb_agg(r),'[]'::jsonb) from (
      select * from amina_staff.journal j where j.entity=p_entity and j.record_id=p_id order by j.happened_at desc,j.id desc limit 21 offset greatest(0,p_offset)
    ) r)
  ) into result;
  return result;
end $$;

revoke all on function public.get_staff_session(), public.list_staff(), public.register_staff(uuid,text,text,text,uuid),
  public.update_staff(uuid,text,text,boolean), public.record_staff_password_link(uuid),
  public.get_staff_journal(uuid,timestamptz,timestamptz,text,text,text,integer),
  public.get_record_staff_history(text,text,integer) from public, anon, authenticated, service_role;
grant execute on function public.get_staff_session(), public.list_staff(), public.update_staff(uuid,text,text,boolean),
  public.record_staff_password_link(uuid), public.get_staff_journal(uuid,timestamptz,timestamptz,text,text,text,integer),
  public.get_record_staff_history(text,text,integer) to authenticated;
grant execute on function public.register_staff(uuid,text,text,text,uuid) to service_role;
notify pgrst, 'reload schema';
commit;
