begin;
do $$
declare oid uuid:=gen_random_uuid(); rid uuid:=gen_random_uuid(); link uuid; result jsonb;
before_total numeric := (public.admin_order_summary()->>'deliveredToday')::numeric;
begin
 assert not has_function_privilege('anon','public.admin_order_summary()','execute');
 assert not has_function_privilege('authenticated','public.issue_tracking_link(uuid,uuid)','execute');
 insert into public.orders(id,status,total_amount,created_at) values(oid,'delivered',123,now()-interval '2 months');
 assert (public.admin_order_summary()->>'deliveredToday')::numeric=before_total+123;
 insert into public.order_items(order_id,product_id,product_name,color_name,size,quantity,unit_price,total_price)
 values(oid,'qa-insight','Тест','Лазурь','111',999,1,999);
 assert public.admin_order_summary()->'sizes' @> '[{"label":"111","units":999}]'::jsonb;
 assert public.admin_order_summary()->'colors' @> '[{"label":"Лазурь","units":999}]'::jsonb;
 assert jsonb_array_length(public.admin_order_summary()->'dailyRevenue')=14;
 insert into amina_checkout.order_requests(request_id,fingerprint,order_id) values(rid,'abc',oid);
 assert public.issue_tracking_link(oid,gen_random_uuid()) is null;
 link:=public.issue_tracking_link(oid,rid);
 assert link is not null and link=public.issue_tracking_link(oid,rid);
 result:=public.track_purchase(link);
 assert result->>'status'='delivered' and not result ?| array['address','phone','email','full_name','id'];
 update amina_checkout.tracking_links set expires_at=now() where token=link;
 assert public.track_purchase(link) is null;
 update amina_checkout.tracking_links set expires_at=now()+interval '1 day', revoked_at=now() where token=link;
 assert public.track_purchase(link) is null;
 begin
   perform public.manage_tracking_link(oid,false);
   raise exception 'unexpected access';
 exception when insufficient_privilege then null;
 end;
 perform set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000001',true);
 perform set_config('request.jwt.claims','{"aal":"aal2","session_id":"b2000000-0000-4000-8000-000000000001"}',true);
 link:=public.manage_tracking_link(oid,false);
 assert public.track_purchase(link) is not null;
 perform public.manage_tracking_link(oid,true);
 assert public.track_purchase(link) is null;
end $$;
rollback;
