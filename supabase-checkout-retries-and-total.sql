-- Apply after supabase-secure-checkout-rpc.sql. Deploy with the updated checkout
-- because the old public RPC signature is retired by this migration.
-- Before applying, add these Vault secrets (no trailing slash in the URL):
--   amina_checkout_supabase_url: the Supabase project URL
--   amina_checkout_edge_key: a key accepted by send-order-telegram (use the
--     legacy anon JWT if the Edge Function requires JWT gateway verification).
begin;

create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

do $$
begin
  if (select count(distinct name) from vault.decrypted_secrets
      where name in ('amina_checkout_supabase_url', 'amina_checkout_edge_key')
        and nullif(trim(decrypted_secret), '') is not null) <> 2 then
    raise exception 'Configure the checkout Telegram secrets in Vault before applying this migration';
  end if;
end;
$$;

create schema if not exists amina_checkout;
revoke all on schema amina_checkout from public, anon, authenticated;

-- Existing orders need no backfill. Keep the key reserved even if an order
-- is later deleted by an operator.
create table if not exists amina_checkout.order_requests (
  request_id uuid primary key,
  fingerprint bytea not null,
  order_id uuid references public.orders(id) on delete set null
);
revoke all on amina_checkout.order_requests from public, anon, authenticated;
alter table amina_checkout.order_requests enable row level security;

-- Keep the existing checkout implementation and its pricing and promo rules.
do $$
begin
  if to_regprocedure('public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb)') is not null then
    alter function public.create_order_secure(text, text, text, text, text, text, text, text, text, jsonb)
      set schema amina_checkout;
  end if;
end;
$$;

revoke all on function amina_checkout.create_order_secure(
  text, text, text, text, text, text, text, text, text, jsonb
) from public, anon, authenticated, service_role;
alter function amina_checkout.create_order_secure(
  text, text, text, text, text, text, text, text, text, jsonb
) set search_path = '';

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
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fingerprint bytea;
  v_previous amina_checkout.order_requests%rowtype;
  v_created record;
  v_notification jsonb;
  v_url text;
  v_edge_key text;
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

  -- Stock updates can lock the product through the stock sync trigger.
  -- Take variant locks first, in a consistent order, before locking prices.
  perform pv.id
  from public.product_variants pv
  join jsonb_to_recordset(p_items) as item(product_id text, color_name text, color_hex text, size text)
    on (pv.product_id, pv.color_name, pv.color_hex, pv.size) =
       (item.product_id, item.color_name, item.color_hex, item.size)
  order by pv.id
  for update of pv;

  -- Hold prices steady across the existing RPC's totals and line item reads.
  perform p.id
  from public.products p
  where p.id in (select elem ->> 'product_id' from jsonb_array_elements(p_items) as items(elem))
  order by p.id
  for no key update;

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

  insert into amina_checkout.order_requests (request_id, fingerprint, order_id)
  values (p_request_id, v_fingerprint, v_created.order_id);

  select jsonb_build_object(
    'orderId', o.id, 'fullName', o.full_name, 'phone', o.phone, 'city', o.city,
    'address', coalesce(o.address, ''), 'deliveryMethod', o.delivery_method,
    'paymentMethod', o.payment_method, 'comment', coalesce(o.comment, ''),
    'promoCode', coalesce(o.promo_code, ''), 'totalAmount', o.total_amount,
    'items', (
      select jsonb_agg(jsonb_build_object(
        'name', i.product_name, 'color', i.color_name, 'size', i.size,
        'quantity', i.quantity, 'price', i.unit_price
      ))
      from public.order_items i where i.order_id = o.id
    )
  ) into v_notification
  from public.orders o where o.id = v_created.order_id;

  select decrypted_secret into strict v_url
  from vault.decrypted_secrets where name = 'amina_checkout_supabase_url';
  select decrypted_secret into strict v_edge_key
  from vault.decrypted_secrets where name = 'amina_checkout_edge_key';

  -- pg_net starts the request after commit. Replays return before enqueueing.
  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/send-order-telegram',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', v_edge_key
    ) || case when left(v_edge_key, 3) = 'sb_' then '{}'::jsonb
              else jsonb_build_object('Authorization', 'Bearer ' || v_edge_key) end,
    body := v_notification,
    timeout_milliseconds := 10000
  );

  return query select v_created.order_id, v_created.subtotal, v_created.discount_amount,
    v_created.delivery_amount, v_created.total_amount;
end;
$$;

revoke all on function public.create_order_secure(
  text, text, text, text, text, text, text, text, text, jsonb, uuid, numeric
) from public, anon, authenticated, service_role;
grant execute on function public.create_order_secure(
  text, text, text, text, text, text, text, text, text, jsonb, uuid, numeric
) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
