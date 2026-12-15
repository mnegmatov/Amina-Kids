-- Security and functional hardening discovered by the 2026-12-15 audit.
-- Apply to an existing database after supabase-store-upgrades.sql and supabase-shop-looks.sql.
begin;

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

revoke all on function public.validate_promo_code(text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.validate_promo_code(text, text) to anon, authenticated;

create or replace function public.set_admin_shop_look_published(p_id uuid, p_is_published boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  if p_is_published is null then
    raise exception 'Укажите статус публикации' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(673341, 1);

  update public.shop_looks
  set is_published = p_is_published,
      is_active = case when p_is_published then is_active else false end,
      updated_at = now()
  where id = p_id;

  if not found then
    raise exception 'Образ не найден' using errcode = '22023';
  end if;
end $$;

revoke all on function public.set_admin_shop_look_published(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.set_admin_shop_look_published(uuid, boolean) to authenticated;

revoke update (is_published, is_active, updated_at) on public.shop_looks from authenticated;
grant select on public.shop_looks to authenticated;

do $$
begin
  if to_regprocedure('public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb)') is not null then
    execute 'revoke all on function public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb) from public, anon, authenticated, service_role';
  end if;
  if to_regprocedure('public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb,uuid,numeric)') is not null then
    execute 'revoke all on function public.create_order_secure(text,text,text,text,text,text,text,text,text,jsonb,uuid,numeric) from public, anon, authenticated, service_role';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
