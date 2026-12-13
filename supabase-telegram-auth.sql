-- Apply after installing the shared notification secret in Vault and Edge secrets.
begin;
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

revoke all on function amina_checkout.process_order_notifications() from public, anon, authenticated, service_role;
commit;
