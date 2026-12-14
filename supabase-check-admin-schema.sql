-- Read-only diagnostics for the Amina Kids admin schema.
-- Run manually in Supabase SQL Editor for the environment you are checking
-- (production or preview). These statements only read catalog metadata and
-- never modify data. Compare the output with the migrations listed in the
-- deployment report before deploying the admin UI.
select 'table product_collections' as check_name,
       to_regclass('public.product_collections') is not null as present
union all
select 'table shop_looks', to_regclass('public.shop_looks') is not null
union all
select 'table shop_look_pins', to_regclass('public.shop_look_pins') is not null
union all
select 'column products.archived_at',
       exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'products' and column_name = 'archived_at')
union all
select 'column products.show_on_home',
       exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'products' and column_name = 'show_on_home')
union all
select 'column products.collection_id',
       exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'products' and column_name = 'collection_id')
union all
select 'column product_collections.home_product_ids',
       exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'product_collections' and column_name = 'home_product_ids')
union all
select 'column product_collections.cover_url is nullable',
       coalesce((select is_nullable = 'YES' from information_schema.columns
                 where table_schema = 'public' and table_name = 'product_collections' and column_name = 'cover_url'), false)
union all
select 'function delete_admin_product(text)',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_admin_product')
union all
select 'function delete_admin_product returns jsonb',
       coalesce((select pg_get_function_result(p.oid) = 'jsonb' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'delete_admin_product' limit 1), false)
union all
select 'function delete_admin_product_collection(uuid)',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_admin_product_collection')
union all
select 'function is_storage_image_unused(text)',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'is_storage_image_unused')
union all
select 'function save_admin_shop_look(uuid, jsonb, jsonb)',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'save_admin_shop_look')
union all
select 'function delete_admin_shop_look(uuid)',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_admin_shop_look')
union all
select 'RLS enabled on product_collections',
       coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.product_collections')), false)
union all
select 'RLS enabled on shop_looks',
       coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.shop_looks')), false)
union all
select 'RLS enabled on shop_look_pins',
       coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.shop_look_pins')), false)
union all
select 'admin role can execute delete_admin_product',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_admin_product'
                 and has_function_privilege('authenticated', p.oid, 'EXECUTE'))
order by check_name;
