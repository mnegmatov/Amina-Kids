begin;
insert into auth.users(id) values ('de100000-0000-4000-8000-000000000001');
insert into public.admin_users(user_id) values ('de100000-0000-4000-8000-000000000001');
insert into public.products(id, name, price, in_stock) values ('qa-review-sku', 'QA товар', 100, true), ('qa-unbought-sku', 'QA другой товар', 100, true);
insert into public.orders(id, status) values
  ('de100000-0000-4000-8000-000000000001', 'delivered'),
  ('de100000-0000-4000-8000-000000000002', 'cancelled');
insert into public.order_items(order_id, product_id, product_name, quantity)
values ('de100000-0000-4000-8000-000000000001', 'qa-review-sku', 'QA товар', 1),
       ('de100000-0000-4000-8000-000000000002', 'qa-review-sku', 'QA товар', 1);

set local role authenticated;
select set_config('request.jwt.claim.sub','de100000-0000-4000-8000-000000000003',true);
do $$ begin
  begin
    perform public.issue_review_invite('de100000-0000-4000-8000-000000000001');
    raise exception 'Ordinary user issued an invite';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub','de100000-0000-4000-8000-000000000001',true);
do $$ begin
  begin
    perform public.issue_review_invite('de100000-0000-4000-8000-000000000002');
    raise exception 'Cancelled order accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
select set_config('test.old_token', public.issue_review_invite('de100000-0000-4000-8000-000000000001')::text, true);
select set_config('test.token', public.issue_review_invite('de100000-0000-4000-8000-000000000001')::text, true);
set local role anon;
do $$
declare token uuid := current_setting('test.token')::uuid;
begin
  if exists(select 1 from public.get_review_invite_products(current_setting('test.old_token')::uuid)) then
    raise exception 'Old token accepted';
  end if;
  if (select count(*) from public.get_review_invite_products(token)) <> 1 then
    raise exception 'Invite did not offer exactly the purchased product';
  end if;
  begin
    insert into public.product_reviews(id, product_id) values ('qa-bypass', 'qa-review-sku');
    raise exception 'Direct guest insertion accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.submit_purchase_review(token, 'qa-unbought-sku', 'QA', 5, 'QA review');
    raise exception 'Unpurchased item accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.submit_purchase_review(token, 'qa-review-sku', 'QA', 6, 'QA review');
    raise exception 'Invalid rating accepted';
  exception when invalid_parameter_value then null;
  end;
  perform public.submit_purchase_review(token, 'qa-review-sku', 'QA', 5, 'QA review');
  if exists(select 1 from public.product_reviews where product_id = 'qa-review-sku') then
    raise exception 'Pending review visible publicly';
  end if;
  begin
    perform public.submit_purchase_review(token, 'qa-review-sku', 'QA', 5, 'Duplicate');
    raise exception 'Duplicate review accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
set local role authenticated;
update public.product_reviews set status = 'approved' where product_id = 'qa-review-sku';
set local role anon;
do $$ begin
  if not exists(select 1 from public.product_reviews where product_id = 'qa-review-sku' and purchase_verified) then
    raise exception 'Moderated purchase review not visible';
  end if;
end $$;
rollback;
