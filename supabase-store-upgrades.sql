-- Apply after supabase-checkout-retries-and-total.sql and before publishing the new frontend.
-- Publish the approved privacy-policy version before enabling checkout. Without
-- an active policy, checkout fails closed. To publish, use a unique version and
-- approved body:
--   begin;
--   update amina_checkout.privacy_policies set is_current = false where is_current;
--   insert into amina_checkout.privacy_policies (version, body, is_current)
--   values ('<version>', '<approved policy>', true);
--   commit;
-- Historical orders are neither backfilled with consent nor assumed to have reservations.
begin;

alter table public.promo_codes
  alter column discount_percentage drop not null,
  add column if not exists fixed_amount numeric(12,2),
  add column if not exists minimum_subtotal numeric(12,2) not null default 0,
  add column if not exists assigned_phone text;

alter table public.promo_codes drop constraint if exists promo_codes_discount_rule;
alter table public.promo_codes add constraint promo_codes_discount_rule check (
  ((discount_percentage is not null and discount_percentage > 0 and discount_percentage <= 100 and fixed_amount is null)
    or (discount_percentage is null and fixed_amount is not null and fixed_amount > 0 and fixed_amount <> 'NaN'::numeric))
  and minimum_subtotal >= 0 and minimum_subtotal <> 'NaN'::numeric
  and (assigned_phone is null or assigned_phone ~ '^[0-9]{7,15}$')
);

-- Promo row access remains protected by the existing admin-only RLS policies.
revoke all on public.promo_codes from public, anon, authenticated;
grant select, insert, update, delete on public.promo_codes to authenticated;
grant select (fixed_amount, minimum_subtotal, assigned_phone),
      insert (fixed_amount, minimum_subtotal, assigned_phone),
      update (fixed_amount, minimum_subtotal, assigned_phone)
on public.promo_codes to authenticated;

create table if not exists amina_checkout.privacy_policies (
  version text primary key check (length(btrim(version)) between 1 and 100),
  body text not null check (length(btrim(body)) > 0),
  is_current boolean not null default false
);
create unique index if not exists checkout_privacy_one_current
  on amina_checkout.privacy_policies (is_current) where is_current;

create or replace function amina_checkout.preserve_privacy_policy()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.version is distinct from new.version or old.body is distinct from new.body then
    raise exception 'Опубликуйте новую версию политики' using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists checkout_preserve_privacy_policy on amina_checkout.privacy_policies;
create trigger checkout_preserve_privacy_policy
  before update of version, body on amina_checkout.privacy_policies
  for each row execute function amina_checkout.preserve_privacy_policy();

alter table public.orders
  add column if not exists privacy_policy_version text references amina_checkout.privacy_policies(version),
  add column if not exists privacy_accepted_at timestamptz;
grant select (privacy_policy_version, privacy_accepted_at) on public.orders to authenticated;

-- Status updates from the admin UI must not create or alter evidence of consent.
create or replace function amina_checkout.protect_order_consent()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.privacy_policy_version is not null or current_user in ('anon', 'authenticated') then
    raise exception 'Запись согласия на обработку данных изменять нельзя' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists checkout_protect_order_consent on public.orders;
create trigger checkout_protect_order_consent
  before update of privacy_policy_version, privacy_accepted_at on public.orders
  for each row when (old.privacy_policy_version is distinct from new.privacy_policy_version
    or old.privacy_accepted_at is distinct from new.privacy_accepted_at)
  execute function amina_checkout.protect_order_consent();


create table if not exists amina_checkout.order_reservations (
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text not null,
  color_name text not null,
  color_hex text not null,
  size text not null,
  quantity integer not null check (quantity > 0),
  primary key (order_id, product_id, color_name, color_hex, size)
);
alter table amina_checkout.order_reservations
  add column if not exists auto_expire boolean not null default true;

create table if not exists amina_checkout.order_promo_uses (
  order_id uuid primary key references public.orders(id) on delete cascade,
  promo_id uuid not null references public.promo_codes(id) on delete cascade
);
create index if not exists checkout_order_promo_uses_promo on amina_checkout.order_promo_uses(promo_id);
create table if not exists amina_checkout.order_rate_limits (
  ip_fingerprint text not null check (ip_fingerprint ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  attempts integer not null check (attempts between 1 and 10),
  primary key (ip_fingerprint, window_start)
);

alter table amina_checkout.order_reservations enable row level security;
alter table amina_checkout.order_promo_uses enable row level security;
alter table amina_checkout.order_rate_limits enable row level security;
alter table amina_checkout.privacy_policies enable row level security;
revoke all on amina_checkout.order_reservations, amina_checkout.order_promo_uses, amina_checkout.order_rate_limits, amina_checkout.privacy_policies
  from public, anon, authenticated, service_role;
revoke all on function amina_checkout.preserve_privacy_policy(), amina_checkout.protect_order_consent() from public, anon, authenticated, service_role;

create or replace function public.get_privacy_policy(p_version text)
returns table (version text, body text)
language sql stable
security definer
set search_path = ''
as $$
  select p.version, p.body from amina_checkout.privacy_policies p
  where case when p_version is null then p.is_current else p.version = p_version end;
$$;

create or replace function amina_checkout.require_privacy_consent(p_version text)
returns text language plpgsql set search_path = '' as $$
declare
  v_current text;
begin
  -- Keep policy publication and checkout consent on one version, even when
  -- the first published version replaces an empty policy table.
  lock table amina_checkout.privacy_policies in share mode;
  select p.version into v_current from amina_checkout.privacy_policies p where p.is_current;
  if v_current is null or p_version is distinct from v_current then
    raise exception 'Подтвердите действующую политику конфиденциальности. При необходимости обновите страницу.'
      using errcode = 'AM002';
  end if;
  return v_current;
end;
$$;

create or replace function amina_checkout.promo_available(p_promo public.promo_codes)
returns boolean language sql stable set search_path = '' as $$
  select p_promo.id is not null and p_promo.is_active
    and (p_promo.expires_at is null or p_promo.expires_at > now())
    and (p_promo.usage_limit is null or p_promo.usage_count < p_promo.usage_limit);
$$;

create or replace function public.consume_order_rate_limit(p_ip_fingerprint text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_window timestamptz := date_trunc('minute', now());
begin
  if p_ip_fingerprint is null or p_ip_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid rate-limit key' using errcode = '22023';
  end if;
  insert into amina_checkout.order_rate_limits (ip_fingerprint, window_start, attempts)
  values (p_ip_fingerprint, v_window, 1)
  on conflict (ip_fingerprint, window_start) do update
    set attempts = amina_checkout.order_rate_limits.attempts + 1
    where amina_checkout.order_rate_limits.attempts < 10;
  return found;
end;
$$;

-- Older clients can still preview ordinary percent codes using the original result shape.
create or replace function public.validate_promo_code(p_code text)
returns table (is_valid boolean, discount_percentage numeric)
language sql stable
security definer
set search_path = ''
as $$
  with eligible as (
    select pc.discount_percentage from public.promo_codes pc
    where upper(pc.code) = upper(trim(p_code))
      and amina_checkout.promo_available(pc)
      and pc.assigned_phone is null and pc.minimum_subtotal = 0 and pc.fixed_amount is null
  )
  select true, eligible.discount_percentage from eligible
  union all
  select false, null::numeric where not exists (select 1 from eligible);
$$;

create or replace function public.validate_promo_code(p_code text, p_phone text)
returns table (is_valid boolean, needs_phone boolean, discount_percentage numeric, fixed_amount numeric, minimum_subtotal numeric)
language sql stable
security definer
set search_path = ''
as $$
  with contact as (
    select regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') as phone
  ),
  found as (
    select pc.*
    from public.promo_codes pc
    where upper(pc.code) = upper(trim(p_code))
      and amina_checkout.promo_available(pc)
  ),
  evaluated as (
    select f.*, c.phone, (f.assigned_phone is null or f.assigned_phone = c.phone) as permitted
    from found f cross join contact c
  )
  select coalesce(e.permitted, false) as is_valid,
         case
           when e.code is null and c.phone = '' then true
           when e.assigned_phone is not null and c.phone = '' then true
           else false
         end as needs_phone,
         case when e.permitted then e.discount_percentage end as discount_percentage,
         case when e.permitted then e.fixed_amount end as fixed_amount,
         coalesce(case when e.permitted then e.minimum_subtotal end, 0) as minimum_subtotal
  from contact c
  left join evaluated e on true;
$$;

-- Same authoritative checkout implementation with the extended promo rules
-- and a reservation per order item.
create or replace function amina_checkout.create_order_secure(
  p_full_name text,
  p_phone text,
  p_email text,
  p_city text,
  p_address text,
  p_delivery_method text,
  p_payment_method text,
  p_comment text,
  p_promo_code text,
  p_items jsonb -- [{ "product_id": "...", "color_name": "...", "color_hex": "...", "size": "...", "quantity": 2 }, ...]
)
returns table (
  order_id uuid,
  subtotal numeric,
  discount_amount numeric,
  delivery_amount numeric,
  total_amount numeric
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid;
  v_order_id uuid := gen_random_uuid();
  v_subtotal numeric := 0;
  v_discount_amount numeric := 0;
  v_delivery_amount numeric := 0;
  v_total numeric := 0;
  v_item_data jsonb;
  v_price numeric;
  v_qty int;
  v_product_id text;
  v_product_name text;
  v_color_name text;
  v_color_hex text;
  v_size text;
  v_variant_id bigint;
  v_stock_quantity int;
  v_seen_variants text[] := '{}';
  v_variant_key text;
  v_affected_product_ids text[] := '{}';
  v_pid text;
  v_promo_id uuid;
  v_promo public.promo_codes%rowtype;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Корзина пуста' using errcode = '22023';
  end if;

  if p_delivery_method not in ('courier', 'pickup', 'showroom') then
    raise exception 'Некорректный способ доставки' using errcode = '22023';
  end if;

  if p_payment_method not in ('card', 'cash') then
    raise exception 'Некорректный способ оплаты' using errcode = '22023';
  end if;

  if p_full_name is null or length(trim(p_full_name)) = 0 then
    raise exception 'Укажите имя получателя' using errcode = '22023';
  end if;

  if p_phone is null or length(trim(p_phone)) = 0 then
    raise exception 'Укажите номер телефона' using errcode = '22023';
  end if;

  if p_city is null or length(trim(p_city)) = 0 then
    raise exception 'Укажите город' using errcode = '22023';
  end if;

  if p_delivery_method = 'showroom' and trim(p_city) <> 'Худжанд' then
    raise exception 'Самовывоз из магазина доступен только в Худжанде' using errcode = '22023';
  end if;

  -- Recompute subtotal from authoritative `products.price`, validate variant existence,
  -- lock the variant row to protect against race conditions, check available stock,
  -- and decrement `product_variants.stock_quantity`.
  for v_item_data in select elem from jsonb_array_elements(p_items) as items_src(elem)
  loop
    v_product_id := v_item_data ->> 'product_id';
    v_color_name := v_item_data ->> 'color_name';
    v_color_hex := v_item_data ->> 'color_hex';
    v_size := v_item_data ->> 'size';

    if (v_item_data ->> 'quantity') is null or (v_item_data ->> 'quantity') !~ '^[0-9]+$' then
      raise exception 'Некорректное количество товара' using errcode = '22023';
    end if;
    v_qty := (v_item_data ->> 'quantity')::int;

    if v_product_id is null or length(v_product_id) = 0 then
      raise exception 'Некорректный товар в заказе' using errcode = '22023';
    end if;

    if v_color_name is null or length(trim(v_color_name)) = 0
       or v_color_hex is null or length(trim(v_color_hex)) = 0
       or v_size is null or length(trim(v_size)) = 0 then
      raise exception 'Некорректный вариант товара (цвет/размер) в заказе' using errcode = '22023';
    end if;

    if v_qty <= 0 or v_qty > 100 then
      raise exception 'Некорректное количество товара' using errcode = '22023';
    end if;

    -- Prevent duplicate variant lines in the same request payload
    v_variant_key := v_product_id || '|' || v_color_name || '|' || v_color_hex || '|' || v_size;
    if v_variant_key = any(v_seen_variants) then
      raise exception 'Товар % (% / %) указан в заказе более одного раза', v_product_id, v_color_name, v_size
        using errcode = '22023';
    end if;
    v_seen_variants := array_append(v_seen_variants, v_variant_key);

    -- Lock the specific variant row with FOR UPDATE to prevent race conditions.
    -- Fetch price and product name from the authoritative `public.products` record.
    v_variant_id := null;
    v_stock_quantity := null;
    v_product_name := null;
    v_price := null;

    select pv.id, pv.stock_quantity, p.name, p.price
    into v_variant_id, v_stock_quantity, v_product_name, v_price
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    where pv.product_id = v_product_id
      and pv.color_name = v_color_name
      and pv.color_hex = v_color_hex
      and pv.size = v_size
    for update of pv;

    if v_variant_id is null then
      raise exception 'Товар % недоступен в варианте % / %', v_product_id, v_color_name, v_size
        using errcode = '22023';
    end if;

    if v_price is null then
      raise exception 'Товар % не найден', v_product_id using errcode = '22023';
    end if;

    -- Validate stock quantity
    if coalesce(v_stock_quantity, 0) < v_qty then
      if coalesce(v_stock_quantity, 0) <= 0 then
        raise exception 'Товар «%» (% / %) закончился на складе',
          coalesce(v_product_name, v_product_id), v_color_name, v_size
          using errcode = '22023';
      else
        raise exception 'Недостаточно товара «%» (% / %) на складе. В наличии: %, запрошено: %',
          coalesce(v_product_name, v_product_id), v_color_name, v_size, v_stock_quantity, v_qty
          using errcode = '22023';
      end if;
    end if;

    -- Decrement inventory stock
    update public.product_variants
    set stock_quantity = stock_quantity - v_qty
    where id = v_variant_id;

    if not (v_product_id = any(v_affected_product_ids)) then
      v_affected_product_ids := array_append(v_affected_product_ids, v_product_id);
    end if;

    v_subtotal := v_subtotal + v_price * v_qty;
  end loop;

  -- Synchronize in_stock flag on products if all variants of a product are now out of stock
  foreach v_pid in array v_affected_product_ids
  loop
    if not exists (
      select 1 from public.product_variants
      where product_id = v_pid and stock_quantity > 0
    ) then
      update public.products set in_stock = false where id = v_pid;
    end if;
  end loop;

  if nullif(trim(p_promo_code), '') is not null then
    select pc.* into v_promo
    from public.promo_codes pc
    where upper(pc.code) = upper(trim(p_promo_code))
    for update;
  end if;

  if amina_checkout.promo_available(v_promo)
      and v_subtotal >= v_promo.minimum_subtotal
      and (v_promo.assigned_phone is null
        or v_promo.assigned_phone = regexp_replace(p_phone, '[^0-9]', '', 'g'))
  then
    v_promo_id := v_promo.id;
    v_discount_amount := least(v_subtotal, coalesce(v_promo.fixed_amount, round(v_subtotal * v_promo.discount_percentage / 100)));
    update public.promo_codes set usage_count = usage_count + 1 where id = v_promo_id;
    p_promo_code := v_promo.code;
  else
    p_promo_code := null;
  end if;

  -- Delivery fee, matching CheckoutPage's existing rule: free for showroom
  -- pickup, free above 5000 somoni, otherwise 390.
  if p_delivery_method = 'showroom' then
    v_delivery_amount := 0;
  elsif (v_subtotal - v_discount_amount) >= 5000 then
    v_delivery_amount := 0;
  else
    v_delivery_amount := 390;
  end if;

  v_total := v_subtotal - v_discount_amount + v_delivery_amount;

  -- Find-or-create customer. Runs as SECURITY DEFINER, so this does not
  -- require anon/authenticated to have direct INSERT/UPDATE/SELECT grants
  -- on `customers` — see supabase-customers-policies.sql for the lockdown
  -- this makes possible.
  if p_phone is not null and length(trim(p_phone)) > 0 then
    select id into v_customer_id from public.customers where phone = trim(p_phone);

    if v_customer_id is null then
      insert into public.customers (full_name, phone, email, city, address)
      values (
        trim(p_full_name),
        trim(p_phone),
        nullif(trim(coalesce(p_email, '')), ''),
        nullif(trim(coalesce(p_city, '')), ''),
        nullif(trim(coalesce(p_address, '')), '')
      )
      returning id into v_customer_id;
    end if;
  end if;

  insert into public.orders (
    id, customer_id, full_name, phone, email, city, address,
    delivery_method, payment_method, comment, promo_code,
    subtotal, discount_amount, delivery_amount, total_amount, status
  ) values (
    v_order_id, v_customer_id, trim(p_full_name), trim(coalesce(p_phone, '')),
    nullif(trim(coalesce(p_email, '')), ''), trim(p_city),
    nullif(trim(coalesce(p_address, '')), ''),
    p_delivery_method, p_payment_method,
    nullif(trim(coalesce(p_comment, '')), ''), p_promo_code,
    v_subtotal, v_discount_amount, v_delivery_amount, v_total, 'pending'
  );

  insert into public.order_items (
    order_id, product_id, product_name, color_name, color_hex, size, quantity, unit_price, total_price
  )
  select
    v_order_id,
    item_row.value ->> 'product_id',
    p.name,
    item_row.value ->> 'color_name',
    item_row.value ->> 'color_hex',
    item_row.value ->> 'size',
    (item_row.value ->> 'quantity')::int,
    p.price,
    p.price * (item_row.value ->> 'quantity')::int
  from jsonb_array_elements(p_items) as item_row
  join public.products p on p.id = item_row.value ->> 'product_id';

  insert into amina_checkout.order_reservations (order_id, product_id, color_name, color_hex, size, quantity)
  select oi.order_id, oi.product_id, oi.color_name, oi.color_hex, oi.size, oi.quantity
  from public.order_items oi where oi.order_id = v_order_id;

  if v_promo_id is not null then
    insert into amina_checkout.order_promo_uses (order_id, promo_id) values (v_order_id, v_promo_id);
  end if;

  return query select v_order_id, v_subtotal, v_discount_amount, v_delivery_amount, v_total;
end;
$$;


create or replace function public.create_order_secure(
  p_full_name text,
  p_phone text,
  p_email text,
  p_city text,
  p_address text,
  p_delivery_method text,
  p_payment_method text,
  p_comment text,
  p_promo_code text,
  p_items jsonb
)
returns table (
  order_id uuid,
  subtotal numeric,
  discount_amount numeric,
  delivery_amount numeric,
  total_amount numeric
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  lock table amina_checkout.privacy_policies in share mode;
  if exists (select 1 from amina_checkout.privacy_policies where is_current) then
    perform amina_checkout.require_privacy_consent(null);
  end if;
  perform amina_checkout.lock_order_prices(p_items);
  return query
    select r.* from amina_checkout.create_order_secure(
      p_full_name, p_phone, p_email, p_city, p_address, p_delivery_method,
      p_payment_method, p_comment, p_promo_code, p_items
    ) r;
end;
$$;

create or replace function amina_checkout.create_confirmed_order(
  p_full_name text,
  p_phone text,
  p_email text,
  p_city text,
  p_address text,
  p_delivery_method text,
  p_payment_method text,
  p_comment text,
  p_promo_code text,
  p_items jsonb,
  p_request_id uuid,
  p_expected_total numeric,
  p_privacy_policy_version text,
  p_allow_legacy boolean
)
returns table (
  order_id uuid,
  subtotal numeric,
  discount_amount numeric,
  delivery_amount numeric,
  total_amount numeric
)
language plpgsql
set search_path = ''
as $$
declare
  v_fingerprint bytea;
  v_previous amina_checkout.order_requests%rowtype;
  v_created record;
  v_policy_version text;
begin
  if p_request_id is null or p_expected_total is null
     or not (p_expected_total >= 0 and p_expected_total < 1e16)
     or p_expected_total <> round(p_expected_total, 2)
     or p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Недействительное подтверждение заказа' using errcode = '22023';
  end if;

  v_fingerprint := sha256(convert_to(jsonb_build_array(
    p_full_name, p_phone, p_email, p_city, p_address, p_delivery_method,
    p_payment_method, p_comment, p_promo_code, p_items
  )::text, 'UTF8'));

  -- Serialize retries before checking stock, prices or promo availability.
  perform pg_advisory_xact_lock(42001, hashtext(p_request_id::text));
  select r.* into v_previous
  from amina_checkout.order_requests r
  where r.request_id = p_request_id;

  if found then
    if v_previous.fingerprint <> v_fingerprint then
      raise exception 'Ключ запроса уже относится к другому заказу' using errcode = '22023';
    end if;
    if v_previous.order_id is null then
      raise exception 'Этот заказ был удалён. Свяжитесь с нами для уточнения.' using errcode = '22023';
    end if;
    return query
      select o.id, o.subtotal, o.discount_amount, o.delivery_amount, o.total_amount
      from public.orders o where o.id = v_previous.order_id;
    return;
  end if;

  lock table amina_checkout.privacy_policies in share mode;
  if not p_allow_legacy or exists (select 1 from amina_checkout.privacy_policies where is_current) then
    v_policy_version := amina_checkout.require_privacy_consent(p_privacy_policy_version);
  end if;
  perform amina_checkout.lock_order_prices(p_items);

  select r.* into strict v_created
  from amina_checkout.create_order_secure(
    p_full_name, p_phone, p_email, p_city, p_address, p_delivery_method,
    p_payment_method, p_comment, p_promo_code, p_items
  ) r;

  -- Leaving via an exception rolls back every order, inventory and promo write.
  if v_created.total_amount <> p_expected_total then
    raise exception 'Сумма заказа изменилась. Подтвердите новую сумму.'
      using errcode = 'AM001', detail = jsonb_build_object(
        'subtotal', v_created.subtotal,
        'discountAmount', v_created.discount_amount,
        'deliveryAmount', v_created.delivery_amount,
        'totalAmount', v_created.total_amount
      )::text;
  end if;

  if v_policy_version is not null then
    update public.orders o
    set privacy_policy_version = v_policy_version, privacy_accepted_at = now()
    where o.id = v_created.order_id;
  end if;

  insert into amina_checkout.order_requests (
    request_id, fingerprint, order_id, notification_status, notification_due_at
  ) values (p_request_id, v_fingerprint, v_created.order_id, 'pending', now());

  return query select v_created.order_id, v_created.subtotal, v_created.discount_amount,
    v_created.delivery_amount, v_created.total_amount;
end;
$$;

create or replace function public.create_order_secure(
  p_full_name text,
  p_phone text,
  p_email text,
  p_city text,
  p_address text,
  p_delivery_method text,
  p_payment_method text,
  p_comment text,
  p_promo_code text,
  p_items jsonb,
  p_request_id uuid,
  p_expected_total numeric
)
returns table (
  order_id uuid,
  subtotal numeric,
  discount_amount numeric,
  delivery_amount numeric,
  total_amount numeric
)
language sql
security definer
set search_path = ''
as $$
  select * from amina_checkout.create_confirmed_order(
    p_full_name, p_phone, p_email, p_city, p_address, p_delivery_method, p_payment_method,
    p_comment, p_promo_code, p_items, p_request_id, p_expected_total, null, true
  );
$$;

create or replace function public.create_order_secure(
  p_full_name text,
  p_phone text,
  p_email text,
  p_city text,
  p_address text,
  p_delivery_method text,
  p_payment_method text,
  p_comment text,
  p_promo_code text,
  p_items jsonb,
  p_request_id uuid,
  p_expected_total numeric,
  p_privacy_policy_version text
)
returns table (
  order_id uuid,
  subtotal numeric,
  discount_amount numeric,
  delivery_amount numeric,
  total_amount numeric
)
language sql
security definer
set search_path = ''
as $$
  select * from amina_checkout.create_confirmed_order(
    p_full_name, p_phone, p_email, p_city, p_address, p_delivery_method, p_payment_method,
    p_comment, p_promo_code, p_items, p_request_id, p_expected_total, p_privacy_policy_version, false
  );
$$;

-- Run for both existing admin clients and the new UI under the original orders RLS.
create or replace function amina_checkout.return_cancelled_order_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected integer;
  v_returned integer;
begin
  select count(*) into v_expected from amina_checkout.order_reservations r where r.order_id = old.id;
  if v_expected = 0 then
    return new;
  end if;

  if old.status = 'cancelled' then
    raise exception 'Отменённый заказ нельзя открыть повторно. Создайте новый заказ.' using errcode = '22023';
  end if;
  if old.status = 'delivered' or (old.status = 'shipped' and new.status <> 'delivered') then
    raise exception 'Заказ уже отправлен. Оформите возврат товара отдельно.' using errcode = '22023';
  end if;
  if new.status <> 'cancelled' then
    if new.status <> 'pending' then
      update amina_checkout.order_reservations set auto_expire = false
      where order_id = old.id and auto_expire;
    end if;
    return new;
  end if;

  -- Variant rows can be recreated by the existing catalogue editor.
  -- Match the full SKU and use checkout's variant-then-product lock order.
  perform pv.id
  from public.product_variants pv
  join amina_checkout.order_reservations r
    using (product_id, color_name, color_hex, size)
  where r.order_id = old.id
  order by pv.id for update of pv;

  perform p.id from public.products p
  where p.id in (select r.product_id from amina_checkout.order_reservations r where r.order_id = old.id)
  order by p.id for no key update;

  update public.product_variants pv
  set stock_quantity = pv.stock_quantity + r.quantity
  from amina_checkout.order_reservations r
  where r.order_id = old.id
    and (pv.product_id, pv.color_name, pv.color_hex, pv.size) = (r.product_id, r.color_name, r.color_hex, r.size);
  get diagnostics v_returned = row_count;
  if v_returned <> v_expected then
    raise exception 'Вариант товара отсутствует. Восстановите его в каталоге, затем отмените заказ.' using errcode = '22023';
  end if;

  update public.products p set in_stock = true
  where p.id in (select r.product_id from amina_checkout.order_reservations r where r.order_id = old.id);

  update public.promo_codes pc set usage_count = greatest(0, pc.usage_count - 1)
  from amina_checkout.order_promo_uses u where u.order_id = old.id and pc.id = u.promo_id;
  return new;
end;
$$;

drop trigger if exists checkout_return_cancelled_order_stock on public.orders;
create trigger checkout_return_cancelled_order_stock before update of status on public.orders
  for each row when (old.status is distinct from new.status)
  execute function amina_checkout.return_cancelled_order_stock();

create or replace function amina_checkout.expire_pending_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_count integer;
begin
  with expired as (
    select o.id from public.orders o
    where o.status = 'pending'
      and o.created_at < now() - interval '24 hours'
      and exists (select 1 from amina_checkout.order_reservations r where r.order_id = o.id and r.auto_expire)
    order by o.created_at
    for update skip locked
    limit 200
  )
  update public.orders o set status = 'cancelled'
  from expired e where o.id = e.id;
  get diagnostics v_count = row_count;
  delete from amina_checkout.order_rate_limits where window_start < now() - interval '2 hours';
  return v_count;
end;
$$;

-- Enable pg_cron in Supabase before rollout to activate automatic expiration.
do $$
declare v_job_id bigint;
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    select jobid into v_job_id from cron.job where jobname = 'amina-expire-pending-orders';
    if v_job_id is null then
      perform cron.schedule('amina-expire-pending-orders', '*/15 * * * *',
        'select amina_checkout.expire_pending_orders()');
    else
      update cron.job set schedule = '*/15 * * * *',
        command = 'select amina_checkout.expire_pending_orders()' where jobid = v_job_id;
    end if;
  else
    raise notice 'pg_cron is not enabled; enable it to expire pending checkout reservations automatically';
  end if;
end $$;

revoke all on function amina_checkout.require_privacy_consent(text),
  amina_checkout.promo_available(public.promo_codes),
  amina_checkout.create_order_secure(text, text, text, text, text, text, text, text, text, jsonb),
  amina_checkout.create_confirmed_order(text, text, text, text, text, text, text, text, text, jsonb, uuid, numeric, text, boolean),
  amina_checkout.return_cancelled_order_stock(), amina_checkout.expire_pending_orders(),
  public.consume_order_rate_limit(text)
from public, anon, authenticated, service_role;

revoke all on function public.get_privacy_policy(text),
  public.validate_promo_code(text), public.validate_promo_code(text, text),
  public.create_order_secure(text, text, text, text, text, text, text, text, text, jsonb),
  public.create_order_secure(text, text, text, text, text, text, text, text, text, jsonb, uuid, numeric),
  public.create_order_secure(text, text, text, text, text, text, text, text, text, jsonb, uuid, numeric, text),
  public.consume_order_rate_limit(text)
from public, anon, authenticated, service_role;

grant execute on function public.get_privacy_policy(text),
  public.validate_promo_code(text), public.validate_promo_code(text, text)
to anon, authenticated;
grant execute on function public.create_order_secure(text, text, text, text, text, text, text, text, text, jsonb, uuid, numeric, text),
  public.consume_order_rate_limit(text) to service_role;

notify pgrst, 'reload schema';
commit;
