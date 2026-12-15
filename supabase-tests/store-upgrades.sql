-- Run in a test database after applying store upgrades and expiry isolation:
-- psql -v ON_ERROR_STOP=1 -f supabase-tests/store-upgrades.sql
-- Fixtures, checkout calls, consent and cancellations are all rolled back.
begin;

do $$
begin
  if has_function_privilege('anon', 'public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb)', 'EXECUTE')
     or has_function_privilege('anon', 'public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb,uuid,numeric)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb,uuid,numeric)', 'EXECUTE') then
    raise exception 'Legacy checkout overload is publicly executable after store upgrades';
  end if;
end;
$$;

do $$
declare
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
  v_product text := 'qa-' || v_suffix;
  v_percent text := 'QA-P-' || upper(v_suffix);
  v_fixed text := 'QA-F-' || upper(v_suffix);
  v_minimum text := 'QA-M-' || upper(v_suffix);
  v_phone text := '990000001';
  v_policy text := 'qa-' || v_suffix;
  v_new_request uuid := gen_random_uuid();
  v_items jsonb;
  v_order record;
  v_previous record;
  v_replay record;
  v_attempt integer;
  v_expired integer;
  v_blocked_order uuid;
begin
  update amina_checkout.privacy_policies set is_current = false where is_current;

  for v_attempt in 1..10 loop
    if not public.consume_order_rate_limit(repeat('a', 64)) then
      raise exception 'Valid rate-limit attempt was rejected';
    end if;
  end loop;
  if public.consume_order_rate_limit(repeat('a', 64)) then
    raise exception 'Rate limit accepted an eleventh attempt in one minute';
  end if;

  insert into public.products (id, name, category_id, subcategory, price, in_stock, gender, age_group)
  values (v_product, 'QA checkout', 'girls', 'QA', 120.50, true, 'girl', '2-5');
  insert into public.product_variants (product_id, color_name, color_hex, size, stock_quantity)
  values (v_product, 'QA', '#AA0011', '98', 8);
  v_items := jsonb_build_array(jsonb_build_object(
    'product_id', v_product, 'color_name', 'QA', 'color_hex', '#AA0011', 'size', '98', 'quantity', 1
  ));

  insert into public.promo_codes (code, discount_percentage, fixed_amount, minimum_subtotal, assigned_phone, usage_limit)
  values (v_percent, 10, null, 0, null, null),
         (v_fixed, null, 25.25, 120, v_phone, 1),
         (v_minimum, null, 50, 200, null, null);

  if not (select is_valid from public.validate_promo_code(v_percent))
     or (select is_valid from public.validate_promo_code(v_fixed))
     or not (select needs_phone and not is_valid and fixed_amount is null from public.validate_promo_code(v_fixed, null))
     or (select is_valid from public.validate_promo_code(v_fixed, '990000002'))
     or not (select is_valid and fixed_amount = 25.25 and minimum_subtotal = 120
        from public.validate_promo_code(v_fixed, v_phone)) then
    raise exception 'Promo preview does not match the legacy or personal rules';
  end if;

  begin
    perform * from public.create_order_secure(
      'QA', v_phone, null, 'Душанбе', null, 'showroom', 'cash', null, null, v_items
    );
    raise exception 'Store pickup outside Khujand was accepted';
  exception when invalid_parameter_value then
    if sqlerrm <> 'Самовывоз из магазина доступен только в Худжанде' then
      raise;
    end if;
  end;

  select * into strict v_previous from public.create_order_secure(
    'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, v_percent, v_items
  );
  if v_previous.total_amount is distinct from 108.50 then
    raise exception 'Legacy percentage checkout changed';
  end if;
  update public.orders set status = 'cancelled' where id = v_previous.order_id;

  select * into strict v_previous from public.create_order_secure(
    'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, v_minimum, v_items
  );
  if v_previous.total_amount is distinct from 120.50
    or (select usage_count from public.promo_codes where code = v_minimum) <> 0 then
    raise exception 'Promo was applied below the minimum subtotal';
  end if;
  update public.orders set status = 'cancelled' where id = v_previous.order_id;

  begin
    perform * from public.create_order_secure(
      'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, null, v_items, v_new_request, 120.50, null
    );
    raise exception 'Order accepted without a published privacy policy';
  exception when sqlstate 'AM002' then null;
  end;

  select * into strict v_previous from public.create_order_secure(
    'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, null, v_items, gen_random_uuid(), 120.50
  );
  update public.orders set status = 'cancelled' where id = v_previous.order_id;

  insert into amina_checkout.privacy_policies (version, body, is_current)
  values (v_policy, 'Synthetic policy for this rolled-back test', true);
  if (select version from public.get_privacy_policy(null)) is distinct from v_policy then
    raise exception 'Published policy is not available';
  end if;

  begin
    perform * from public.create_order_secure(
      'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, v_fixed, v_items, v_new_request, 95.25
    );
    raise exception 'Order accepted without privacy consent';
  exception when sqlstate 'AM002' then null;
  end;

  begin
    perform * from public.create_order_secure(
      'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, v_fixed, v_items, v_new_request, 95.25, 'obsolete'
    );
    raise exception 'Order accepted an obsolete consent version';
  exception when sqlstate 'AM002' then null;
  end;

  begin
    perform * from public.create_order_secure(
      'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, v_fixed, v_items, v_new_request, 120.50, v_policy
    );
    raise exception 'Order was created without confirming the revised total';
  exception when sqlstate 'AM001' then null;
  end;

  if (select stock_quantity from public.product_variants where product_id = v_product) <> 8
    or (select usage_count from public.promo_codes where code = v_fixed) <> 0 then
    raise exception 'Rejected checkout changed stock or promo usage';
  end if;

  select * into strict v_order from public.create_order_secure(
    'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, v_fixed, v_items, v_new_request, 95.25, v_policy
  );
  select * into strict v_replay from public.create_order_secure(
    'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, v_fixed, v_items, v_new_request, 95.25
  );

  if v_order.order_id is distinct from v_replay.order_id
    or v_order.discount_amount is distinct from 25.25
    or (select stock_quantity from public.product_variants where product_id = v_product) <> 7
    or (select usage_count from public.promo_codes where code = v_fixed) <> 1
    or not exists (select 1 from public.orders where id = v_order.order_id
      and privacy_policy_version = v_policy and privacy_accepted_at is not null)
    or (select count(*) from amina_checkout.order_requests
      where order_id = v_order.order_id and notification_status = 'pending') <> 1 then
    raise exception 'Checkout or replay did not preserve the agreed total, consent or queue';
  end if;

  begin
    update public.orders set privacy_policy_version = null where id = v_order.order_id;
    raise exception 'Recorded consent was changed';
  exception when insufficient_privilege then null;
  end;

  -- Catalogue edits can replace the variant row ID before cancellation.
  delete from public.product_variants where product_id = v_product;
  insert into public.product_variants (product_id, color_name, color_hex, size, stock_quantity)
  values (v_product, 'QA', '#AA0011', '98', 7);
  update public.orders set status = 'cancelled' where id = v_order.order_id;
  update public.orders set status = 'cancelled' where id = v_order.order_id;

  if (select stock_quantity from public.product_variants where product_id = v_product) <> 8
    or (select usage_count from public.promo_codes where code = v_fixed) <> 0 then
    raise exception 'Cancellation did not restore stock and promo capacity exactly once';
  end if;

  begin
    update public.orders set status = 'pending' where id = v_order.order_id;
    raise exception 'Cancelled order was reopened without a new reservation';
  exception when invalid_parameter_value then null;
  end;

  select * into strict v_order from public.create_order_secure(
    'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, null, v_items, gen_random_uuid(), 120.50, v_policy
  );
  update public.orders set created_at = now() - interval '25 hours' where id = v_order.order_id;
  select * into strict v_previous from public.create_order_secure(
    'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, null, v_items, gen_random_uuid(), 120.50, v_policy
  );
  update public.orders set created_at = now() - interval '25 hours', status = 'confirmed'
  where id = v_previous.order_id;
  v_expired := amina_checkout.expire_pending_orders();
  if v_expired <> 1
    or (select status from public.orders where id = v_order.order_id) <> 'cancelled'
    or (select status from public.orders where id = v_previous.order_id) <> 'confirmed'
    or (select stock_quantity from public.product_variants where product_id = v_product) <> 7 then
    raise exception 'Expiry did not return only unconfirmed inventory';
  end if;

  update public.orders set status = 'pending' where id = v_previous.order_id;
  if amina_checkout.expire_pending_orders() <> 0 then
    raise exception 'A formerly confirmed order was automatically cancelled';
  end if;
  update public.orders set status = 'cancelled' where id = v_previous.order_id;

  select order_id into strict v_blocked_order from public.create_order_secure(
    'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, null, v_items, gen_random_uuid(), 120.50, v_policy
  );
  update amina_checkout.order_reservations set size = 'missing-test-size'
  where order_id = v_blocked_order;
  update public.orders set created_at = now() - interval '26 hours' where id = v_blocked_order;
  select * into strict v_order from public.create_order_secure(
    'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, null, v_items, gen_random_uuid(), 120.50, v_policy
  );
  update public.orders set created_at = now() - interval '25 hours' where id = v_order.order_id;
  v_expired := amina_checkout.expire_pending_orders();
  if v_expired <> 1
    or (select status from public.orders where id = v_blocked_order) <> 'pending'
    or (select status from public.orders where id = v_order.order_id) <> 'cancelled' then
    raise exception 'One missing SKU blocked unrelated expiry';
  end if;
  update amina_checkout.order_reservations set size = '98' where order_id = v_blocked_order;
  if amina_checkout.expire_pending_orders() <> 1 then
    raise exception 'Expiry did not resume after SKU repair';
  end if;

  select * into strict v_order from public.create_order_secure(
    'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, null, v_items, gen_random_uuid(), 120.50, v_policy
  );
  update public.orders set status = 'shipped' where id = v_order.order_id;
  begin
    update public.orders set status = 'packing' where id = v_order.order_id;
    raise exception 'A shipped order returned to a stock-restoring state';
  exception when invalid_parameter_value then null;
  end;
  update public.orders set status = 'delivered' where id = v_order.order_id;
  begin
    update public.orders set status = 'cancelled' where id = v_order.order_id;
    raise exception 'A delivered order returned stock automatically';
  exception when invalid_parameter_value then null;
  end;
  if (select stock_quantity from public.product_variants where product_id = v_product) <> 7 then
    raise exception 'Invalid status transition changed stock';
  end if;

  update public.products set archived_at = now() where id = v_product;
  begin
    perform * from public.create_order_secure(
      'QA', v_phone, null, 'Худжанд', null, 'showroom', 'cash', null, null,
      v_items, gen_random_uuid(), 120.50, v_policy
    );
    raise exception 'Archived product could be ordered';
  exception when invalid_parameter_value then
    if sqlerrm <> 'Товар снят с продажи. Обновите корзину.' then raise; end if;
  end;
  if (select stock_quantity from public.product_variants where product_id = v_product) <> 7
    or not exists(select 1 from public.order_items where order_id = v_order.order_id and product_id = v_product) then
    raise exception 'Archiving changed inventory or destroyed order history';
  end if;
end;
$$;

rollback;
