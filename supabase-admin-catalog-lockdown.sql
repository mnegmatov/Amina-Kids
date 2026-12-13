-- Apply only after deploying the admin catalog RPC client.
begin;
revoke insert, update, delete on public.products, public.product_variants from public, anon, authenticated;
revoke insert (id,name,category_id,subcategory,price,old_price,discount,rating,reviews_count,is_new,is_hit,in_stock,description,composition,care,gender,age_group,images),
 update (id,name,category_id,subcategory,price,old_price,discount,rating,reviews_count,is_new,is_hit,in_stock,description,composition,care,gender,age_group,images)
 on public.products from public,anon,authenticated;
revoke insert (id,product_id,color_name,color_hex,size,stock_quantity),
 update (id,product_id,color_name,color_hex,size,stock_quantity)
 on public.product_variants from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
