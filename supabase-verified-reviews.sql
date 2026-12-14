-- Apply after supabase-product-reviews-migration.sql, together with the new frontend.
begin;
create schema if not exists amina_review_private;
revoke all on schema amina_review_private from public, anon, authenticated;

create table if not exists amina_review_private.invites (
  order_id uuid primary key references public.orders(id) on delete cascade,
  token_hash bytea not null unique,
  expires_at timestamptz not null
);
create table if not exists amina_review_private.submissions (
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text not null,
  primary key (order_id, product_id)
);
alter table public.product_reviews add column if not exists purchase_verified boolean not null default false;
revoke insert, update on public.product_reviews from public, anon, authenticated;
grant update (status) on public.product_reviews to authenticated;
drop policy if exists "Anyone can submit a pending review" on public.product_reviews;
drop trigger if exists product_reviews_public_insert_guard on public.product_reviews;

create or replace function public.issue_review_invite(p_order_id uuid)
returns uuid language plpgsql security definer
set search_path = ''
as $$
declare v_token uuid := gen_random_uuid();
begin
  if auth.uid() is null or not exists(select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  perform 1 from public.orders where id = p_order_id and status = 'delivered' for update;
  if not found or not exists (
    select 1 from public.order_items i join public.products p on p.id = i.product_id
    where i.order_id = p_order_id and not exists (
      select 1 from amina_review_private.submissions s where s.order_id = i.order_id and s.product_id = i.product_id)
  ) then
    raise exception 'В заказе нет товаров, доступных для отзыва' using errcode = '22023';
  end if;
  insert into amina_review_private.invites(order_id, token_hash, expires_at)
  values (p_order_id, sha256(convert_to(v_token::text, 'UTF8')), now() + interval '30 days')
  on conflict (order_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at;
  return v_token;
end $$;

create or replace function public.get_review_invite_products(p_token uuid)
returns table(product_id text, product_name text)
language sql stable security definer
set search_path = ''
as $$
  select i.product_id, min(i.product_name)
  from amina_review_private.invites t
  join public.orders o on o.id = t.order_id and o.status = 'delivered'
  join public.order_items i on i.order_id = o.id
  join public.products p on p.id = i.product_id
  where t.token_hash = sha256(convert_to(p_token::text, 'UTF8')) and t.expires_at > now()
    and not exists (
      select 1 from amina_review_private.submissions s where s.order_id = o.id and s.product_id = i.product_id)
  group by i.product_id order by min(i.product_name)
$$;

create or replace function public.submit_purchase_review(p_token uuid, p_product_id text, p_author text, p_rating integer, p_comment text)
returns void language plpgsql security definer
set search_path = ''
as $$
declare v_order uuid;
begin
  if p_rating is null or p_rating not between 1 and 5
    or coalesce(length(btrim(p_author)), 0) not between 1 and 100
    or coalesce(length(btrim(p_comment)), 0) not between 1 and 2000 then
    raise exception 'Проверьте имя, оценку и текст отзыва' using errcode = '22023';
  end if;
  -- Match the lock order of invite issuance. Recheck the token after locking.
  select o.id into v_order from public.orders o
  join amina_review_private.invites t on t.order_id = o.id
  where o.status = 'delivered' and t.token_hash = sha256(convert_to(p_token::text, 'UTF8'))
    and t.expires_at > now() for update of o;
  if not found or not exists (select 1 from public.get_review_invite_products(p_token) p where p.product_id = p_product_id) then
    raise exception 'Товар или ссылка больше недоступны для отзыва' using errcode = '22023';
  end if;
  insert into amina_review_private.submissions(order_id, product_id) values (v_order, p_product_id);
  insert into public.product_reviews(id, product_id, author, rating, review_date, comment, verified, purchase_verified, status, created_at)
  values (gen_random_uuid(), p_product_id, btrim(p_author), p_rating, current_date, btrim(p_comment), true, true, 'pending', now());
end $$;

revoke all on function public.issue_review_invite(uuid) from public, anon, authenticated;
revoke all on function public.get_review_invite_products(uuid), public.submit_purchase_review(uuid,text,text,integer,text)
  from public, anon, authenticated;
grant execute on function public.issue_review_invite(uuid) to authenticated;
grant execute on function public.get_review_invite_products(uuid), public.submit_purchase_review(uuid,text,text,integer,text)
  to anon, authenticated;
notify pgrst, 'reload schema';
commit;
