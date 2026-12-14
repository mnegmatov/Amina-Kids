-- Apply after supabase-product-collections.sql. Existing collections remain hidden on the home page.
begin;
alter table public.product_collections
  add column if not exists home_visible boolean not null default false,
  add column if not exists home_title text check (length(btrim(home_title)) between 1 and 100),
  add column if not exists home_product_ids text[] not null default '{}' check (cardinality(home_product_ids) <= 24);
notify pgrst,'reload schema';
commit;
