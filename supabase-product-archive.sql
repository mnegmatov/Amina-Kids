begin;
alter table public.products add column if not exists archived_at timestamptz;
alter table public.products enable row level security;
drop policy if exists products_archive_visibility on public.products;
create policy products_archive_visibility on public.products
as restrictive for select to authenticated using (
  archived_at is null or exists(select 1 from public.admin_users where user_id = auth.uid())
);

drop policy if exists products_archive_guest_visibility on public.products;
create policy products_archive_guest_visibility on public.products
as restrictive for select to anon using (archived_at is null);

create or replace function public.set_admin_product_archived(p_id text, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists(select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  if p_archived is null then raise exception 'Укажите статус архива' using errcode = '22023'; end if;
  update public.products
    set archived_at = case when p_archived then coalesce(archived_at, now()) else null end
    where id = p_id;
  if not found then raise exception 'Товар не найден' using errcode = '22023'; end if;
end $$;
revoke all on function public.set_admin_product_archived(text,boolean) from public, anon, authenticated;
grant execute on function public.set_admin_product_archived(text,boolean) to authenticated;

-- Every order creation path inserts order lines in the same transaction.
-- Lock each product against archiving until the order commits.
create or replace function amina_checkout.reject_archived_order_item()
returns trigger
language plpgsql
set search_path = ''
as $$
declare v_archived_at timestamptz;
begin
  select p.archived_at into v_archived_at from public.products p
    where p.id = new.product_id for share;
  if v_archived_at is not null then
    raise exception 'Товар снят с продажи. Обновите корзину.' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists checkout_reject_archived_order_item on public.order_items;
create trigger checkout_reject_archived_order_item before insert on public.order_items
for each row execute function amina_checkout.reject_archived_order_item();
notify pgrst, 'reload schema';
commit;
