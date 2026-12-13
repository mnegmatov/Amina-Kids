-- Apply after supabase-secure-checkout-rpc.sql. Both public RPC signatures
-- remain available. Apply this file first, then deploy the updated frontend.
-- Historical expansion phase only. Follow with supabase-store-upgrades.sql,
-- deploy the same-origin order endpoint, then supabase-checkout-lockdown.sql.
-- Never re-run this file after lockdown: it restores anonymous execution on
-- the 12-argument checkout RPC.
-- The old frontend still invokes send-order-telegram itself.
--
-- For the updated frontend, configure these Vault secrets (checkout works
-- before they are configured and the worker will retry pending deliveries):
--   amina_checkout_supabase_url: the Supabase project URL
--   amina_checkout_edge_key: a key accepted by send-order-telegram (use the
--     legacy anon JWT if the Edge Function requires JWT gateway verification).
--
-- Operators can inspect order_id and notification_* on amina_checkout.order_requests.
-- For needs_review, compare the order ID with the Telegram chat and Edge logs.
-- If delivery is confirmed, set notification_status = 'sent'. If non-delivery
-- is confirmed, set notification_status = 'pending', notification_due_at = now(),
-- and notification_http_id = null for that order. Never retry an unknown result
-- blindly, because the Edge Function may have sent the message before timing out.
begin;

create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;
create extension if not exists pg_cron;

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

-- Use the required request row as the durable outbox. Rows from an earlier
-- deployment have NULL status and may already have notified Telegram.
alter table amina_checkout.order_requests
  add column if not exists notification_status text
    check (notification_status in ('pending', 'sending', 'sent', 'needs_review')),
  add column if not exists notification_due_at timestamptz,
  add column if not exists notification_started_at timestamptz,
  add column if not exists notification_http_id bigint,
  add column if not exists notification_attempts integer not null default 0,
  add column if not exists notification_issue text;

create index if not exists order_requests_notification_due
  on amina_checkout.order_requests (notification_due_at)
  where notification_status in ('pending', 'sending');

-- Keep the existing checkout implementation and its pricing and promo rules.
do $$
begin
  if to_regprocedure('amina_checkout.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb)') is null then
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

-- Use the same lock order across legacy and new checkout traffic during rollout.
create or replace function amina_checkout.lock_order_prices(p_items jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    return;
  end if;

  -- Stock updates can lock the product through the stock sync trigger.
  -- Take variant locks first, in a consistent order, before locking prices.
  perform pv.id
  from public.product_variants pv
  join jsonb_array_elements(p_items) as items(elem)
    on (pv.product_id, pv.color_name, pv.color_hex, pv.size) =
       (elem ->> 'product_id', elem ->> 'color_name', elem ->> 'color_hex', elem ->> 'size')
  order by pv.id
  for update of pv;

  -- Hold prices steady across the existing RPC's totals and line item reads.
  perform p.id
  from public.products p
  where p.id in (select elem ->> 'product_id' from jsonb_array_elements(p_items) as items(elem))
  order by p.id
  for no key update;

end;
$$;

revoke all on function amina_checkout.lock_order_prices(jsonb)
  from public, anon, authenticated, service_role;

-- Legacy calls retain their argument names, result shape, and client-side
-- Telegram dispatch. They do not have a request key or a confirmed total.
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
  perform amina_checkout.lock_order_prices(p_items);
  return query
    select r.* from amina_checkout.create_order_secure(
      p_full_name, p_phone, p_email, p_city, p_address, p_delivery_method,
      p_payment_method, p_comment, p_promo_code, p_items
    ) r;
end;
$$;

revoke all on function public.create_order_secure(
  text, text, text, text, text, text, text, text, text, jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.create_order_secure(
  text, text, text, text, text, text, text, text, text, jsonb
) to anon, authenticated;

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

  insert into amina_checkout.order_requests (
    request_id, fingerprint, order_id, notification_status, notification_due_at
  ) values (p_request_id, v_fingerprint, v_created.order_id, 'pending', now());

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

-- Runs as the scheduling database role. Anonymous or authenticated sessions
-- cannot call it or see pending orders. Network work only happens here.
create or replace function amina_checkout.process_order_notifications()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_job record;
  v_response record;
  v_content jsonb;
  v_telegram_result jsonb;
  v_notification jsonb;
  v_url text;
  v_edge_key text;
  v_notification_secret text;
  v_http_id bigint;
  v_known_rejection boolean;
  v_retry_seconds double precision;
begin
  select max(nullif(trim(decrypted_secret), '')) filter (where name = 'amina_checkout_supabase_url'),
         max(nullif(trim(decrypted_secret), '')) filter (where name = 'amina_checkout_edge_key'),
         max(nullif(trim(decrypted_secret), '')) filter (where name = 'amina_checkout_notification_secret')
  into v_url, v_edge_key, v_notification_secret
  from vault.decrypted_secrets
  where name in ('amina_checkout_supabase_url', 'amina_checkout_edge_key', 'amina_checkout_notification_secret');

  for v_job in
    select r.* from amina_checkout.order_requests r
    where r.notification_status in ('pending', 'sending') and r.notification_due_at <= now()
    order by r.notification_due_at, r.request_id
    limit 25
    for update skip locked
  loop
    if v_job.notification_status = 'sending' then
      select response.status_code, response.content, response.timed_out, response.error_msg
      into v_response
      from net._http_response response
      where response.id = v_job.notification_http_id
        and response.created >= v_job.notification_started_at;

      if not found then
        if v_job.notification_started_at < now() - interval '10 minutes' then
          update amina_checkout.order_requests
          set notification_status = 'needs_review', notification_issue = 'response_missing'
          where request_id = v_job.request_id;
        else
          update amina_checkout.order_requests set notification_due_at = now() + interval '1 minute'
          where request_id = v_job.request_id;
        end if;
        continue;
      end if;

      begin
        v_content := v_response.content::jsonb;
      exception when data_exception then
        v_content := null;
      end;
      -- The deployed Edge Function wraps Telegram's response under "result".
      v_telegram_result := coalesce(v_content -> 'result', v_content);

      if v_response.status_code between 200 and 299
         and (v_telegram_result -> 'ok') = 'true'::jsonb
         and jsonb_typeof(v_telegram_result #> '{result,message_id}') = 'number'
         and (v_content -> 'success') = 'true'::jsonb then
        update amina_checkout.order_requests
        set notification_status = 'sent', notification_issue = null
        where request_id = v_job.request_id;
        continue;
      end if;

      -- Retry only when the request never connected, the Edge worker never
      -- started, or an explicit Telegram rejection was returned. A timeout,
      -- generic 5xx, or lost response may follow a successful Telegram send.
      v_known_rejection :=
        (v_response.status_code is null and not coalesce(v_response.timed_out, false)
          and v_response.error_msg ~* '^(failed to connect|could not resolve host|could not connect|couldn.t connect)')
        or (v_response.status_code = 503 and v_content ->> 'code' = 'BOOT_ERROR')
        or (v_telegram_result -> 'ok' = 'false'::jsonb
          and (v_telegram_result ->> 'error_code' = '429'
            or v_telegram_result ->> 'error_code' ~ '^5[0-9]{2}$'));

      v_retry_seconds := least(60, power(2, least(v_job.notification_attempts, 6))) * 60;
      if v_telegram_result #>> '{parameters,retry_after}' ~ '^[0-9]{1,8}$' then
        v_retry_seconds := greatest(v_retry_seconds, (v_telegram_result #>> '{parameters,retry_after}')::integer);
      end if;

      update amina_checkout.order_requests
      set notification_status = case when v_known_rejection then 'pending' else 'needs_review' end,
          notification_due_at = now() + v_retry_seconds * interval '1 second',
          notification_http_id = case when v_known_rejection then null else notification_http_id end,
          notification_issue = case when v_known_rejection then 'delivery_rejected' else 'delivery_unknown' end
      where request_id = v_job.request_id;
      continue;
    end if;

    if v_job.order_id is null then
      update amina_checkout.order_requests
      set notification_status = 'needs_review', notification_issue = 'order_deleted'
      where request_id = v_job.request_id;
      continue;
    end if;

    if v_url is null or v_edge_key is null or v_notification_secret is null then
      update amina_checkout.order_requests
      set notification_due_at = now() + interval '5 minutes', notification_issue = 'vault_config_missing'
      where request_id = v_job.request_id;
      continue;
    end if;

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
    from public.orders o where o.id = v_job.order_id;

    -- The pg_net request and its ID commit together. Roll back this attempt
    -- if enqueueing fails, while retaining the durable order and pending job.
    begin
      v_http_id := net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/send-order-telegram',
        headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_edge_key, 'x-amina-notification-secret', v_notification_secret)
          || case when left(v_edge_key, 3) = 'sb_' then '{}'::jsonb
                  else jsonb_build_object('Authorization', 'Bearer ' || v_edge_key) end,
        body := v_notification,
        timeout_milliseconds := 30000
      );
      if v_http_id is null then
        raise exception 'pg_net returned no request ID';
      end if;
      update amina_checkout.order_requests
      set notification_status = 'sending', notification_http_id = v_http_id,
          notification_started_at = now(), notification_due_at = now() + interval '1 minute',
          notification_attempts = notification_attempts + 1, notification_issue = null
      where request_id = v_job.request_id;
    exception when others then
      update amina_checkout.order_requests
      set notification_attempts = notification_attempts + 1,
          notification_due_at = now() + least(60, power(2, least(notification_attempts + 1, 6))) * interval '1 minute',
          notification_issue = 'enqueue_failed'
      where request_id = v_job.request_id;
    end;
  end loop;
end;
$$;

revoke all on function amina_checkout.process_order_notifications()
  from public, anon, authenticated, service_role;

select cron.schedule(
  'amina-checkout-telegram',
  '* * * * *',
  'select amina_checkout.process_order_notifications()'
);

notify pgrst, 'reload schema';
commit;
