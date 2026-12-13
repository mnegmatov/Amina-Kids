-- Synthetic schema for a disposable database. Do not apply to a project DB.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema extensions;
create schema vault;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;

create table public.products (
  id text primary key, name text not null, category_id text, subcategory text,
  price numeric not null, in_stock boolean not null, gender text, age_group text,
  old_price numeric, discount integer, rating numeric, reviews_count integer, is_new boolean, is_hit boolean,
  description text, composition text, care text, images jsonb
);
create table public.product_variants (
  id bigint generated always as identity primary key, product_id text references public.products,
  color_name text, color_hex text, size text, stock_quantity integer not null,
  unique (product_id, color_name, color_hex, size)
);
create table public.customers (
  id uuid primary key default gen_random_uuid(), full_name text, phone text unique,
  email text, city text, address text
);
create table public.orders (
  id uuid primary key, customer_id uuid references public.customers, full_name text, phone text,
  email text, city text, address text, delivery_method text, payment_method text, comment text,
  promo_code text, subtotal numeric, discount_amount numeric, delivery_amount numeric,
  total_amount numeric, status text, created_at timestamptz not null default now()
);
create table public.order_items (
  order_id uuid references public.orders, product_id text, product_name text,
  color_name text, color_hex text, size text, quantity integer, unit_price numeric, total_price numeric
);
create table public.admin_users (user_id uuid primary key references auth.users);
alter table public.admin_users enable row level security;
create policy read_own_admin on public.admin_users for select to authenticated using (user_id = auth.uid());
grant select on public.admin_users to authenticated;
create table public.product_reviews (
  id text primary key, product_id text, author text, rating integer, review_date date,
  comment text, verified boolean, created_at timestamptz
);
alter table public.products enable row level security;
create policy "Public can view products" on public.products for select to anon, authenticated using (true);
grant select on public.products to anon, authenticated;
grant select, insert on public.product_reviews to anon, authenticated;
