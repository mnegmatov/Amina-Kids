-- Apply after supabase-verified-reviews.sql.
begin;
create or replace function public.submit_purchase_review(p_token uuid, p_product_id text, p_author text, p_rating integer, p_comment text)
returns void language plpgsql security definer
set search_path = ''
as $$
declare v_order uuid;
begin
  if p_rating is null or p_rating not between 1 and 5
    or coalesce(length(btrim(p_author)), 0) not between 1 and 100
    or coalesce(length(btrim(p_comment)), 0) > 2000 then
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
  values (gen_random_uuid(), p_product_id, btrim(p_author), p_rating, current_date, coalesce(btrim(p_comment), ''), true, true, 'pending', now());
end $$;


-- Keep the existing product rating fields for storefront and old admin clients.
-- Index only published, purchase-verified reviews used in the aggregate.
create index if not exists product_reviews_verified_rating_idx
  on public.product_reviews(product_id) include (rating)
  where status = 'approved' and purchase_verified;

create or replace function public.derive_product_purchase_rating()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  select coalesce(round(avg(r.rating), 2), 0), count(*)
  into new.rating, new.reviews_count
  from public.product_reviews r
  where r.product_id = new.id and r.status = 'approved' and r.purchase_verified;
  return new;
end $$;

drop trigger if exists derive_product_purchase_rating on public.products;
create trigger derive_product_purchase_rating
before insert or update of rating, reviews_count on public.products
for each row execute function public.derive_product_purchase_rating();

create or replace function public.refresh_product_purchase_rating()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  -- Updating the product serializes concurrent moderation and runs the same
  -- aggregation used to guard direct or legacy catalog writes.
  if tg_op in ('UPDATE', 'DELETE') and old.status = 'approved' and old.purchase_verified then
    update public.products set rating = rating where id = old.product_id;
  end if;
  if tg_op in ('UPDATE', 'INSERT') and new.status = 'approved' and new.purchase_verified
    and (tg_op = 'INSERT' or old.product_id is distinct from new.product_id
        or old.status is distinct from 'approved' or old.purchase_verified is not true) then
    update public.products set rating = rating where id = new.product_id;
  end if;
  return null;
end $$;

drop trigger if exists refresh_product_purchase_rating on public.product_reviews;
create trigger refresh_product_purchase_rating
after insert or update of status, rating, purchase_verified, product_id or delete on public.product_reviews
for each row execute function public.refresh_product_purchase_rating();

revoke all on function public.derive_product_purchase_rating(), public.refresh_product_purchase_rating()
  from public, anon, authenticated;

update public.products set rating = rating;
notify pgrst, 'reload schema';
commit;
