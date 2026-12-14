begin;
insert into auth.users(id) values ('de100000-0000-4000-8000-000000000101');
insert into public.admin_users(user_id) values ('de100000-0000-4000-8000-000000000101');
insert into public.products(id, name, price, in_stock, rating, reviews_count)
values ('qa-rating-sku', 'QA товар с оценками', 100, true, 5, 99);
insert into public.product_reviews(id, product_id, author, rating, review_date, comment, purchase_verified, status)
values ('de100000-0000-4000-8000-000000000105', 'qa-rating-sku', 'QA', 1, current_date, 'Старый отзыв', false, 'approved');
insert into public.orders(id, status) values
  ('de100000-0000-4000-8000-000000000103', 'delivered'),
  ('de100000-0000-4000-8000-000000000104', 'delivered');
insert into public.order_items(order_id, product_id, product_name, quantity)
values ('de100000-0000-4000-8000-000000000103', 'qa-rating-sku', 'QA товар', 1),
       ('de100000-0000-4000-8000-000000000104', 'qa-rating-sku', 'QA товар', 1);

set local role authenticated;
select set_config('request.jwt.claim.sub','de100000-0000-4000-8000-000000000101',true);
select set_config('test.rating_token_one', public.issue_review_invite('de100000-0000-4000-8000-000000000103')::text, true);
select set_config('test.rating_token_two', public.issue_review_invite('de100000-0000-4000-8000-000000000104')::text, true);
set local role anon;
select public.submit_purchase_review(current_setting('test.rating_token_one')::uuid, 'qa-rating-sku', 'Первый', 4, null);
select public.submit_purchase_review(current_setting('test.rating_token_two')::uuid, 'qa-rating-sku', 'Второй', 5, '');
do $$ begin
  if not exists(select 1 from public.products where id = 'qa-rating-sku' and rating = 0 and reviews_count = 0) then
    raise exception 'Pending or unverified reviews affected product rating';
  end if;
end $$;

set local role authenticated;
update public.product_reviews set status = 'approved'
where product_id = 'qa-rating-sku' and purchase_verified;
do $$ begin
  if not exists(select 1 from public.products where id = 'qa-rating-sku' and rating = 4.5 and reviews_count = 2) then
    raise exception 'Approval did not aggregate verified scores only';
  end if;
  if (select count(*) from public.product_reviews where product_id = 'qa-rating-sku' and comment = '') <> 2 then
    raise exception 'Optional comments did not preserve both verified ratings';
  end if;
  begin
    update public.product_reviews set purchase_verified = true
    where product_id = 'qa-rating-sku' and not purchase_verified;
    raise exception 'Admin can directly forge purchase verification';
  exception when insufficient_privilege then null;
  end;
end $$;

select public.save_admin_product_placement('qa-rating-sku',
  '{"name":"Сохраняемый товар","price":100,"in_stock":true,"rating":1,"reviews_count":99}',
  '[{"color_name":"Красный","color_hex":"#ff0000","size":"98","stock_quantity":5}]','[]',false);
do $$ begin
  if not exists(select 1 from public.products where id = 'qa-rating-sku' and rating = 4.5 and reviews_count = 2) then
    raise exception 'Ordinary admin product edit overwrote aggregate';
  end if;
end $$;

update public.product_reviews set status = 'rejected' where product_id = 'qa-rating-sku' and rating = 4;
do $$ begin
  if not exists(select 1 from public.products where id = 'qa-rating-sku' and rating = 5 and reviews_count = 1) then
    raise exception 'Rejection did not update aggregate';
  end if;
end $$;
reset role;
delete from public.product_reviews where product_id = 'qa-rating-sku' and rating = 5;
do $$ begin
  if not exists(select 1 from public.products where id = 'qa-rating-sku' and rating = 0 and reviews_count = 0) then
    raise exception 'Deletion did not update aggregate';
  end if;
  if not exists(select 1 from public.product_reviews where product_id = 'qa-rating-sku' and not purchase_verified and status = 'approved') then
    raise exception 'Legacy approved review was removed or changed';
  end if;
end $$;
rollback;
