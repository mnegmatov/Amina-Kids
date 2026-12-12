-- Run after supabase-checkout-lockdown.sql in the disposable database.
do $$
declare
  sig text := 'public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb,uuid,numeric,text)';
begin
  if to_regprocedure('public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb)') is not null
     or to_regprocedure('public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb,uuid,numeric)') is not null
     or has_function_privilege('anon', sig, 'EXECUTE')
     or has_function_privilege('authenticated', sig, 'EXECUTE')
     or not has_function_privilege('service_role', sig, 'EXECUTE') then
    raise exception 'Checkout RPC permissions do not match post-cutover contract';
  end if;
end;
$$;
