-- Use the synthetic local auth fixture, with rollback.
begin;
insert into auth.users (id) values ('a0000000-0000-4000-8000-000000000001');
insert into public.admin_users (user_id) values ('a0000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000002', true);
do $$
begin
  if exists (select 1 from public.promo_codes) then
    raise exception 'Non-admin can view promo rows';
  end if;
  begin
    insert into public.promo_codes (code, discount_percentage) values ('QA-NOADMIN', 10);
    raise exception 'Non-admin can write promo rows';
  exception when insufficient_privilege then null;
  end;
end;
$$;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000001', true);
do $$
begin
  -- The create form submits the full record, even for an ordinary percent code.
  insert into public.promo_codes
    (code, discount_percentage, fixed_amount, minimum_subtotal, assigned_phone, is_active, usage_limit, expires_at)
  values ('QA-CRUD', 10, null, 0, null, true, null, null);
  update public.promo_codes set discount_percentage = null, fixed_amount = 10,
    expires_at = now() + interval '1 day' where code = 'QA-CRUD';
  if not (select is_valid from public.validate_promo_code('QA-CRUD', null)) then
    raise exception 'Active fixed code not accepted';
  end if;
  update public.promo_codes set expires_at = now() - interval '1 day' where code = 'QA-CRUD';
  if (select is_valid from public.validate_promo_code('QA-CRUD', null)) then
    raise exception 'Expired code accepted';
  end if;
  update public.promo_codes set is_active = false, expires_at = null where code = 'QA-CRUD';
  if (select is_valid from public.validate_promo_code('QA-CRUD', null)) then
    raise exception 'Inactive code accepted';
  end if;
  delete from public.promo_codes where code = 'QA-CRUD';
  if not found then raise exception 'Admin cannot delete promo code'; end if;
end;
$$;
-- Unknown and personal codes must have the same row shape for anonymous callers.
insert into public.promo_codes (code, discount_percentage, assigned_phone)
values ('QA-PERSONAL', 10, '992900000001');
do $$
declare
  v_unknown record;
  v_personal record;
  v_wrong record;
begin
  select * into v_unknown from public.validate_promo_code('QA-MISSING', null);
  select * into v_personal from public.validate_promo_code('QA-PERSONAL', null);
  if v_unknown.is_valid is distinct from v_personal.is_valid
     or v_unknown.needs_phone is distinct from v_personal.needs_phone then
    raise exception 'Anonymous promo lookup exposes personal-code existence';
  end if;
  select * into v_unknown from public.validate_promo_code('QA-MISSING', '992900000002');
  select * into v_wrong from public.validate_promo_code('QA-PERSONAL', '992900000002');
  if v_unknown.is_valid is distinct from v_wrong.is_valid
     or v_unknown.needs_phone is distinct from v_wrong.needs_phone then
    raise exception 'Anonymous promo lookup exposes phone binding';
  end if;
end;
$$;
rollback;
