-- Minimal Auth/Storage relations for the isolated PostgreSQL suite.
alter table auth.users add column email text, add column raw_user_meta_data jsonb;
create table auth.sessions(id uuid primary key,user_id uuid not null,created_at timestamptz not null default now());
create table auth.mfa_factors(user_id uuid not null,status text not null,factor_type text not null default 'totp');
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
create schema storage;
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select,insert,update,delete on storage.objects to authenticated;
create policy legacy_images on storage.objects for all to authenticated using (true) with check (true);
insert into auth.users(id,email) values ('b1000000-0000-4000-8000-000000000001','owner@example.test');
insert into public.admin_users(user_id) values ('b1000000-0000-4000-8000-000000000001');
