-- Apply only after the Netlify create-order function and current frontend are
-- deployed and verified. This closes the legacy public checkout RPCs.
--
-- After lockdown use a compatible deploy with the server function. The prior
-- static checkout calls the removed RPCs and cannot restore service. Keep the
-- remaining checkout overload limited to service_role.
begin;

drop function if exists public.create_order_secure(
  text, text, text, text, text, text, text, text, text, jsonb
);
drop function if exists public.create_order_secure(
  text, text, text, text, text, text, text, text, text, jsonb, uuid, numeric
);

revoke all on function public.create_order_secure(
  text, text, text, text, text, text, text, text, text, jsonb, uuid, numeric, text
) from public, anon, authenticated;
grant execute on function public.create_order_secure(
  text, text, text, text, text, text, text, text, text, jsonb, uuid, numeric, text
) to service_role;

revoke all on function public.consume_order_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_order_rate_limit(text) to service_role;

notify pgrst, 'reload schema';
commit;
