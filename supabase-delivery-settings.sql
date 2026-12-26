-- ============================================================================
-- DELIVERY SETTINGS & CITY ZONES — admin-managed shipping tariffs
-- ============================================================================
-- Replaces hardcoded Russian-ruble-era shipping constants (5000 / 390) with
-- realistic Tajikistan defaults managed from /admin/delivery:
--   - Free shipping threshold: 500 somoni (after promo discounts)
--   - Khujand: courier 20 somoni, pickup 15 somoni
--   - Buston & Guliston: courier 25, pickup 20
--   - Istaravshan / Isfara / Kanibadam: courier 35, pickup 25
--   - Dushanbe: courier 40, pickup 30
--   - Bokhtar / Kulob / Regions: courier 45, pickup 35
--   - Fallback (unlisted cities): courier 35, pickup 25
--   - Showroom pickup: 0 somoni (Khujand by default)
--
-- Additive migration: safe to apply to an existing database after
-- supabase-store-upgrades.sql and supabase-audit-hardening-2026-12-15.sql.
-- Does NOT alter existing orders or recreate legacy public RPC overloads.
-- ============================================================================

begin;

create table if not exists public.delivery_settings (
  id int primary key default 1 check (id = 1),
  free_shipping_enabled boolean not null default true,
  free_shipping_threshold numeric(10, 2) not null default 500 check (free_shipping_threshold >= 0),
  default_courier_fee numeric(10, 2) not null default 35 check (default_courier_fee >= 0),
  default_pickup_fee numeric(10, 2) not null default 25 check (default_pickup_fee >= 0),
  showroom_enabled boolean not null default true,
  showroom_city text not null default 'Худжанд' check (length(trim(showroom_city)) between 1 and 120),
  updated_at timestamptz not null default now()
);

create table if not exists public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  city_aliases text[] not null default '{}',
  courier_fee numeric(10, 2) not null default 25 check (courier_fee >= 0),
  pickup_fee numeric(10, 2) not null default 20 check (pickup_fee >= 0),
  free_shipping_threshold numeric(10, 2) null check (free_shipping_threshold is null or free_shipping_threshold >= 0),
  estimated_days text not null default '1–2 дня',
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.delivery_settings enable row level security;
alter table public.delivery_zones enable row level security;

revoke all on table public.delivery_settings from public, anon, authenticated;
revoke all on table public.delivery_zones from public, anon, authenticated;

grant select on table public.delivery_settings to anon, authenticated;
grant insert, update, delete on table public.delivery_settings to authenticated;

grant select on table public.delivery_zones to anon, authenticated;
grant insert, update, delete on table public.delivery_zones to authenticated;

drop policy if exists "Public can read delivery settings" on public.delivery_settings;
create policy "Public can read delivery settings"
on public.delivery_settings
for select
to anon, authenticated
using (true);

drop policy if exists "Admins can insert delivery settings" on public.delivery_settings;
create policy "Admins can insert delivery settings"
on public.delivery_settings
for insert
to authenticated
with check (
  exists (select 1 from public.admin_users au where au.user_id = auth.uid())
);

drop policy if exists "Admins can update delivery settings" on public.delivery_settings;
create policy "Admins can update delivery settings"
on public.delivery_settings
for update
to authenticated
using (
  exists (select 1 from public.admin_users au where au.user_id = auth.uid())
)
with check (
  exists (select 1 from public.admin_users au where au.user_id = auth.uid())
);

drop policy if exists "Admins can delete delivery settings" on public.delivery_settings;
create policy "Admins can delete delivery settings"
on public.delivery_settings
for delete
to authenticated
using (
  exists (select 1 from public.admin_users au where au.user_id = auth.uid())
);

drop policy if exists "Public can read active delivery zones" on public.delivery_zones;
create policy "Public can read active delivery zones"
on public.delivery_zones
for select
to anon
using (is_active);

drop policy if exists "Authenticated can read delivery zones" on public.delivery_zones;
create policy "Authenticated can read delivery zones"
on public.delivery_zones
for select
to authenticated
using (
  is_active
  or exists (select 1 from public.admin_users au where au.user_id = auth.uid())
);

drop policy if exists "Admins can insert delivery zones" on public.delivery_zones;
create policy "Admins can insert delivery zones"
on public.delivery_zones
for insert
to authenticated
with check (
  exists (select 1 from public.admin_users au where au.user_id = auth.uid())
);

drop policy if exists "Admins can update delivery zones" on public.delivery_zones;
create policy "Admins can update delivery zones"
on public.delivery_zones
for update
to authenticated
using (
  exists (select 1 from public.admin_users au where au.user_id = auth.uid())
)
with check (
  exists (select 1 from public.admin_users au where au.user_id = auth.uid())
);

drop policy if exists "Admins can delete delivery zones" on public.delivery_zones;
create policy "Admins can delete delivery zones"
on public.delivery_zones
for delete
to authenticated
using (
  exists (select 1 from public.admin_users au where au.user_id = auth.uid())
);

-- Seed default settings idempotently.
insert into public.delivery_settings (
  id,
  free_shipping_enabled,
  free_shipping_threshold,
  default_courier_fee,
  default_pickup_fee,
  showroom_enabled,
  showroom_city
)
values (1, true, 500, 35, 25, true, 'Худжанд')
on conflict (id) do nothing;

-- Seed default Tajikistan city zones only when the table is empty so admin
-- edits and deletions are preserved on re-runs.
do $$
begin
  if not exists (select 1 from public.delivery_zones) then
    insert into public.delivery_zones (
      name, city_aliases, courier_fee, pickup_fee, free_shipping_threshold, estimated_days, is_active, sort_order
    ) values
      ('Худжанд', array['худжанд', 'khujand'], 20, 15, null, 'В день заказа · 2–4 ч', true, 10),
      ('Бустон и Гулистон', array['бустон', 'гулистон', 'чкаловск', 'кайраккум', 'бободжон гафуров', 'гафуров'], 25, 20, null, 'В день заказа / 1 день', true, 20),
      ('Истаравшан / Исфара / Канибадам', array['истаравшан', 'исфара', 'канибадам', 'пенджикент'], 35, 25, null, '1–2 дня', true, 30),
      ('Душанбе', array['душанбе', 'dushanbe'], 40, 30, null, '1–2 дня', true, 40),
      ('Бохтар / Куляб / Регионы', array['бохтар', 'куляб', 'курган-тюбе', 'турсунзаде', 'вахдат', 'гиссар', 'хорог'], 45, 35, null, '2–3 дня', true, 50);
  end if;
end;
$$;

-- Shared city normalization (mirrors src/lib/deliveryMath.ts).
-- Uses explicit Cyrillic translate() in addition to lower() so case-folding
-- is consistent even under PostgreSQL's C locale.
create or replace function amina_checkout.normalize_city_name(p_city text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
    regexp_replace(
      lower(trim(translate(
        coalesce(p_city, ''),
        'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯё',
        'абвгдеежзийклмнопрстуфхцчшщъыьэюяе'
      ))),
      '\s+', ' ', 'g'
    ),
    '^(г\.|город)\s+', ''
  );
$$;

-- Authoritative delivery fee calculation used by amina_checkout.create_order_secure.
create or replace function amina_checkout.calculate_delivery_fee(
  p_delivery_method text,
  p_city text,
  p_net_subtotal numeric
)
returns numeric
language plpgsql
stable
set search_path = ''
as $$
declare
  v_free_enabled boolean := true;
  v_free_threshold numeric := 500;
  v_default_courier numeric := 35;
  v_default_pickup numeric := 25;
  v_norm_city text := amina_checkout.normalize_city_name(p_city);
  v_zone public.delivery_zones%rowtype;
  v_effective_threshold numeric;
  v_base_fee numeric;
begin
  if p_delivery_method = 'showroom' then
    return 0;
  end if;

  select
    ds.free_shipping_enabled,
    ds.free_shipping_threshold,
    ds.default_courier_fee,
    ds.default_pickup_fee
  into
    v_free_enabled,
    v_free_threshold,
    v_default_courier,
    v_default_pickup
  from public.delivery_settings ds
  where ds.id = 1;

  if not found then
    v_free_enabled := true;
    v_free_threshold := 500;
    v_default_courier := 35;
    v_default_pickup := 25;
  end if;

  if v_norm_city <> '' then
    select dz.*
    into v_zone
    from public.delivery_zones dz
    where dz.is_active
      and (
        amina_checkout.normalize_city_name(dz.name) = v_norm_city
        or exists (
          select 1
          from unnest(regexp_split_to_array(dz.name, '[/,]|\s+и\s+')) as seg(part)
          where amina_checkout.normalize_city_name(seg.part) = v_norm_city
        )
        or exists (
          select 1
          from unnest(dz.city_aliases) as al(alias)
          where amina_checkout.normalize_city_name(al.alias) = v_norm_city
        )
      )
    order by dz.sort_order asc, dz.name asc
    limit 1;
  end if;

  v_effective_threshold := coalesce(v_zone.free_shipping_threshold, v_free_threshold);

  if v_free_enabled and coalesce(p_net_subtotal, 0) >= v_effective_threshold then
    return 0;
  end if;

  if p_delivery_method = 'pickup' then
    v_base_fee := coalesce(v_zone.pickup_fee, v_default_pickup);
  else
    v_base_fee := coalesce(v_zone.courier_fee, v_default_courier);
  end if;

  return greatest(0, round(v_base_fee, 2));
end;
$$;

-- Replace the internal checkout function to read delivery fees and showroom
-- configuration from delivery_settings / delivery_zones.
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
  v_showroom_enabled boolean := true;
  v_showroom_city text := 'Худжанд';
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

  if p_delivery_method = 'showroom' then
    select ds.showroom_enabled, ds.showroom_city
    into v_showroom_enabled, v_showroom_city
    from public.delivery_settings ds
    where ds.id = 1;

    if not found then
      v_showroom_enabled := true;
      v_showroom_city := 'Худжанд';
    end if;

    if not v_showroom_enabled then
      raise exception 'Самовывоз из магазина временно недоступен' using errcode = '22023';
    end if;

    if amina_checkout.normalize_city_name(p_city) <> amina_checkout.normalize_city_name(v_showroom_city) then
      raise exception 'Самовывоз из магазина доступен только в %',
        case when v_showroom_city = 'Худжанд' then 'Худжанде' else v_showroom_city end
        using errcode = '22023';
    end if;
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

    v_variant_key := v_product_id || '|' || v_color_name || '|' || v_color_hex || '|' || v_size;
    if v_variant_key = any(v_seen_variants) then
      raise exception 'Товар % (% / %) указан в заказе более одного раза', v_product_id, v_color_name, v_size
        using errcode = '22023';
    end if;
    v_seen_variants := array_append(v_seen_variants, v_variant_key);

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

    update public.product_variants
    set stock_quantity = stock_quantity - v_qty
    where id = v_variant_id;

    if not (v_product_id = any(v_affected_product_ids)) then
      v_affected_product_ids := array_append(v_affected_product_ids, v_product_id);
    end if;

    v_subtotal := v_subtotal + v_price * v_qty;
  end loop;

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

  -- Dynamic delivery fee computed from delivery_settings & delivery_zones.
  v_delivery_amount := amina_checkout.calculate_delivery_fee(
    p_delivery_method,
    p_city,
    v_subtotal - v_discount_amount
  );

  v_total := v_subtotal - v_discount_amount + v_delivery_amount;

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

revoke all on function amina_checkout.normalize_city_name(text) from public, anon, authenticated, service_role;
revoke all on function amina_checkout.calculate_delivery_fee(text, text, numeric) from public, anon, authenticated, service_role;
revoke all on function amina_checkout.create_order_secure(text, text, text, text, text, text, text, text, text, jsonb) from public, anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;
