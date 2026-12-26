-- Local PostgreSQL test for supabase-delivery-settings.sql.
-- Everything is rolled back at the end of the transaction.
begin;

do $$
declare
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
  v_product text := 'qa-del-' || v_suffix;
  v_policy text := 'qa-del-policy-' || v_suffix;
  v_promo text := 'QADEL10-' || upper(left(v_suffix, 6));
  v_items jsonb;
  v_order record;
  v_non_admin uuid := gen_random_uuid();
  v_zone_id uuid;
begin
  -- Verify public city normalization & default calculations.
  if amina_checkout.normalize_city_name('  г. Худжанд ') <> 'худжанд' then
    raise exception 'normalize_city_name failed for g. Khujand';
  end if;
  if amina_checkout.calculate_delivery_fee('courier', 'Худжанд', 200) <> 20 then
    raise exception 'Expected 20 somoni courier fee for Khujand';
  end if;
  if amina_checkout.calculate_delivery_fee('pickup', 'Худжанд', 200) <> 15 then
    raise exception 'Expected 15 somoni pickup fee for Khujand';
  end if;
  if amina_checkout.calculate_delivery_fee('courier', 'г. Душанбе', 300) <> 40 then
    raise exception 'Expected 40 somoni courier fee for Dushanbe';
  end if;
  if amina_checkout.calculate_delivery_fee('courier', 'Чкаловск', 300) <> 25 then
    raise exception 'Expected 25 somoni alias fee for Chkalovsk (Buston/Guliston)';
  end if;
  if amina_checkout.calculate_delivery_fee('courier', 'Ашт', 300) <> 35 then
    raise exception 'Expected 35 somoni fallback fee for unlisted city';
  end if;
  if amina_checkout.calculate_delivery_fee('courier', 'Душанбе', 500) <> 0 then
    raise exception 'Expected free shipping at 500 somoni';
  end if;
  if amina_checkout.calculate_delivery_fee('showroom', 'Худжанд', 50) <> 0 then
    raise exception 'Expected free showroom pickup';
  end if;

  -- Verify RLS: anon can read settings & active zones, cannot mutate.
  set local role anon;
  perform 1 from public.delivery_settings where id = 1;
  perform 1 from public.delivery_zones limit 1;
  begin
    update public.delivery_settings set free_shipping_threshold = 1 where id = 1;
    raise exception 'anon must not update delivery_settings';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.delivery_zones (name, courier_fee, pickup_fee) values ('Hack', 0, 0);
    raise exception 'anon must not insert delivery_zones';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Non-admin authenticated user cannot mutate delivery_settings or delivery_zones.
  insert into auth.users (id) values (v_non_admin);
  perform set_config('request.jwt.claim.sub', v_non_admin::text, true);
  set local role authenticated;
  update public.delivery_settings set free_shipping_threshold = 1 where id = 1;
  if found then
    raise exception 'non-admin authenticated user must not update delivery_settings';
  end if;
  begin
    insert into public.delivery_zones (name, courier_fee, pickup_fee) values ('Hack2', 0, 0);
    raise exception 'non-admin authenticated user must not insert delivery_zones';
  exception when insufficient_privilege or check_violation then null;
  end;
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);

  -- End-to-end checkout tests via public.create_order_secure (13-arg service_role version).
  update amina_checkout.privacy_policies set is_current = false where is_current;
  insert into amina_checkout.privacy_policies (version, body, is_current)
  values (v_policy, 'QA delivery policy', true);

  insert into public.products (id, name, category_id, subcategory, price, in_stock, gender, age_group)
  values (v_product, 'QA Delivery Dress', 'girls', 'QA', 260, true, 'girl', '2-5');
  insert into public.product_variants (product_id, color_name, color_hex, size, stock_quantity)
  values (v_product, 'QA', '#112233', '98', 20);
  insert into public.promo_codes (code, discount_percentage, fixed_amount, minimum_subtotal, is_active)
  values (v_promo, 10, null, 0, true);

  -- 1 item = 260 somoni in Khujand courier -> +20 = 280.
  v_items := jsonb_build_array(jsonb_build_object(
    'product_id', v_product, 'color_name', 'QA', 'color_hex', '#112233', 'size', '98', 'quantity', 1
  ));
  select * into strict v_order from public.create_order_secure(
    'QA Buyer', '992900111222', 'qa@example.test', 'Худжанд', 'ул. Ленина 1',
    'courier', 'cash', null, null, v_items, gen_random_uuid(), 280, v_policy
  );
  if v_order.delivery_amount <> 20 or v_order.total_amount <> 280 then
    raise exception 'Khujand courier total mismatch: delivery=% total=%', v_order.delivery_amount, v_order.total_amount;
  end if;

  -- 2 items = 520 somoni in Dushanbe courier -> free shipping (>= 500) -> 520.
  v_items := jsonb_build_array(jsonb_build_object(
    'product_id', v_product, 'color_name', 'QA', 'color_hex', '#112233', 'size', '98', 'quantity', 2
  ));
  select * into strict v_order from public.create_order_secure(
    'QA Buyer', '992900111222', 'qa@example.test', 'Душанбе', 'ул. Рудаки 10',
    'courier', 'cash', null, null, v_items, gen_random_uuid(), 520, v_policy
  );
  if v_order.delivery_amount <> 0 or v_order.total_amount <> 520 then
    raise exception 'Free shipping >= 500 mismatch: delivery=% total=%', v_order.delivery_amount, v_order.total_amount;
  end if;

  -- 2 items = 520 minus 10% promo (52) = 468 (< 500) in Dushanbe courier -> +40 = 508.
  select * into strict v_order from public.create_order_secure(
    'QA Buyer', '992900111222', 'qa@example.test', 'Душанбе', 'ул. Рудаки 10',
    'courier', 'cash', null, v_promo, v_items, gen_random_uuid(), 508, v_policy
  );
  if v_order.discount_amount <> 52 or v_order.delivery_amount <> 40 or v_order.total_amount <> 508 then
    raise exception 'Promo below threshold mismatch: disc=% delivery=% total=%', v_order.discount_amount, v_order.delivery_amount, v_order.total_amount;
  end if;

  -- Custom zone override with its own free_shipping_threshold.
  insert into public.delivery_zones (name, city_aliases, courier_fee, pickup_fee, free_shipping_threshold, is_active, sort_order)
  values ('QA Город', array['кастом'], 55, 45, 200, true, 1)
  returning id into v_zone_id;
  if amina_checkout.calculate_delivery_fee('courier', 'кастом', 199) <> 55 then
    raise exception 'Custom zone paid fee failed';
  end if;
  if amina_checkout.calculate_delivery_fee('courier', 'кастом', 200) <> 0 then
    raise exception 'Custom zone free threshold override failed';
  end if;
  delete from public.delivery_zones where id = v_zone_id;

  -- Disabled showroom rejects showroom orders.
  update public.delivery_settings set showroom_enabled = false where id = 1;
  begin
    perform * from public.create_order_secure(
      'QA Buyer', '992900111222', 'qa@example.test', 'Худжанд', null,
      'showroom', 'cash', null, null, v_items, gen_random_uuid(), 520, v_policy
    );
    raise exception 'Disabled showroom must be rejected';
  exception when invalid_parameter_value then
    if sqlerrm <> 'Самовывоз из магазина временно недоступен' then
      raise;
    end if;
  end;
end;
$$;

rollback;
