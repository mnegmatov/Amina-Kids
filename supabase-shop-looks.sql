-- Apply after supabase-product-collections.sql and supabase-collections-management.sql.
begin;

create table if not exists public.shop_looks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  subtitle text check (subtitle is null or length(subtitle) <= 240),
  image_url text check (
    image_url is null
    or (
      length(image_url) <= 2048
      and (
        image_url ~ '^https://[^/]+\.supabase\.co/storage/v1/object/public/product-images/'
        or image_url ~ '^/(catalog|editorial)/[a-zA-Z0-9_./-]+$'
      )
    )
  ),
  image_width integer check (image_width is null or image_width between 1 and 20000),
  image_height integer check (image_height is null or image_height between 1 and 20000),
  is_published boolean not null default false,
  is_active boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not is_active or is_published),
  check (not is_published or image_url is not null)
);

-- Idempotent upgrade for environments that applied an earlier version of this
-- migration: add the same checks that fresh installs get from CREATE TABLE.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.shop_looks'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%is_active%'
      and pg_get_constraintdef(oid) ilike '%is_published%'
  ) then
    alter table public.shop_looks
      add constraint shop_looks_active_requires_published check (not is_active or is_published);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.shop_looks'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%is_published%'
      and pg_get_constraintdef(oid) ilike '%image_url%'
  ) then
    alter table public.shop_looks
      add constraint shop_looks_published_requires_image check (not is_published or image_url is not null);
  end if;
end $$;

create unique index if not exists shop_looks_single_active_idx
  on public.shop_looks ((true))
  where is_active;

create index if not exists shop_looks_published_order_idx
  on public.shop_looks (is_published, is_active desc, sort_order asc, created_at desc);

create table if not exists public.shop_look_pins (
  id uuid primary key default gen_random_uuid(),
  look_id uuid not null references public.shop_looks(id) on delete cascade,
  product_id text not null references public.products(id) on delete cascade,
  color_name text check (color_name is null or length(color_name) <= 80),
  label text check (label is null or length(label) <= 80),
  x_percent numeric(6,3) not null check (x_percent >= 0 and x_percent <= 100),
  y_percent numeric(6,3) not null check (y_percent >= 0 and y_percent <= 100),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists shop_look_pins_look_idx
  on public.shop_look_pins (look_id, sort_order asc);

alter table public.shop_looks enable row level security;
alter table public.shop_look_pins enable row level security;

revoke all on public.shop_looks from public, anon, authenticated;
revoke all on public.shop_look_pins from public, anon, authenticated;

grant select on public.shop_looks to anon, authenticated;
grant select on public.shop_look_pins to anon, authenticated;

drop policy if exists "shop_looks_read_published" on public.shop_looks;
create policy "shop_looks_read_published" on public.shop_looks
for select to anon, authenticated
using (is_published);

drop policy if exists "shop_looks_admin_all" on public.shop_looks;
drop policy if exists "shop_looks_admin_read" on public.shop_looks;
create policy "shop_looks_admin_read" on public.shop_looks
for select to authenticated
using (exists (select 1 from public.admin_users where user_id = auth.uid()));

drop policy if exists "shop_looks_admin_update" on public.shop_looks;
create policy "shop_looks_admin_update" on public.shop_looks
for update to authenticated
using (exists (select 1 from public.admin_users where user_id = auth.uid()))
with check (exists (select 1 from public.admin_users where user_id = auth.uid()));

drop policy if exists "shop_look_pins_read_published" on public.shop_look_pins;
create policy "shop_look_pins_read_published" on public.shop_look_pins
for select to anon, authenticated
using (exists (select 1 from public.shop_looks l where l.id = look_id));

create or replace function public.save_admin_shop_look(
  p_id uuid,
  p_look jsonb,
  p_pins jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_title text := btrim(coalesce(p_look ->> 'title', ''));
  v_subtitle text := nullif(btrim(coalesce(p_look ->> 'subtitle', '')), '');
  v_image_url text := nullif(btrim(coalesce(p_look ->> 'image_url', '')), '');
  v_image_width integer := nullif(p_look ->> 'image_width', '')::integer;
  v_image_height integer := nullif(p_look ->> 'image_height', '')::integer;
  v_is_published boolean := coalesce((p_look ->> 'is_published')::boolean, false);
  v_is_active boolean := coalesce((p_look ->> 'is_active')::boolean, false);
  v_sort_order integer := coalesce((p_look ->> 'sort_order')::integer, 0);
  v_pin jsonb;
  v_idx integer := 0;
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;

  if length(v_title) < 1 or length(v_title) > 120 then
    raise exception 'Укажите название образа до 120 символов' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(673341, 1);

  if p_id is not null then
    perform 1 from public.shop_looks where id = p_id for update;
    if not found then
      raise exception 'Образ не найден' using errcode = '22023';
    end if;
  end if;

  if v_is_active then
    update public.shop_looks
    set is_active = false, updated_at = now()
    where is_active = true and id <> v_id;
  end if;

  insert into public.shop_looks (
    id, title, subtitle, image_url, image_width, image_height,
    is_published, is_active, sort_order, created_at, updated_at
  ) values (
    v_id, v_title, v_subtitle, v_image_url, v_image_width, v_image_height,
    v_is_published, v_is_active, v_sort_order, now(), now()
  )
  on conflict (id) do update
  set title = excluded.title,
      subtitle = excluded.subtitle,
      image_url = excluded.image_url,
      image_width = excluded.image_width,
      image_height = excluded.image_height,
      is_published = excluded.is_published,
      is_active = excluded.is_active,
      sort_order = excluded.sort_order,
      updated_at = now();

  delete from public.shop_look_pins where look_id = v_id;

  if p_pins is not null and jsonb_typeof(p_pins) = 'array' then
    for v_pin in select value from jsonb_array_elements(p_pins)
    loop
      v_idx := v_idx + 1;
      insert into public.shop_look_pins (
        id, look_id, product_id, color_name, label, x_percent, y_percent, sort_order
      ) values (
        coalesce(nullif(v_pin ->> 'id', '')::uuid, gen_random_uuid()),
        v_id,
        v_pin ->> 'product_id',
        nullif(btrim(coalesce(v_pin ->> 'color_name', '')), ''),
        nullif(btrim(coalesce(v_pin ->> 'label', '')), ''),
        round(greatest(0, least(100, (v_pin ->> 'x_percent')::numeric)), 3),
        round(greatest(0, least(100, (v_pin ->> 'y_percent')::numeric)), 3),
        coalesce((v_pin ->> 'sort_order')::integer, v_idx)
      );
    end loop;
  end if;

  return v_id;
end $$;

revoke all on function public.save_admin_shop_look(uuid, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.save_admin_shop_look(uuid, jsonb, jsonb) to authenticated;

create or replace function public.set_active_shop_look(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(673341, 1);

  perform 1 from public.shop_looks where id = p_id and is_published for update;
  if not found then
    raise exception 'Сначала опубликуйте образ' using errcode = '22023';
  end if;

  update public.shop_looks
  set is_active = false, updated_at = now()
  where is_active = true and id <> p_id;

  update public.shop_looks
  set is_active = true, updated_at = now()
  where id = p_id;
end $$;

revoke all on function public.set_active_shop_look(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.set_active_shop_look(uuid) to authenticated;

create or replace function public.delete_admin_shop_look(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_image_url text;
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;

  delete from public.shop_looks
  where id = p_id
  returning image_url into v_image_url;

  return jsonb_build_object(
    'deleted', found,
    'removed_image_url', v_image_url
  );
end $$;

create or replace function public.set_admin_shop_look_published(p_id uuid, p_is_published boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  if p_is_published is null then
    raise exception 'Укажите статус публикации' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(673341, 1);

  update public.shop_looks
  set is_published = p_is_published,
      is_active = case when p_is_published then is_active else false end,
      updated_at = now()
  where id = p_id;

  if not found then
    raise exception 'Образ не найден' using errcode = '22023';
  end if;
end $$;

revoke all on function public.set_admin_shop_look_published(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.set_admin_shop_look_published(uuid, boolean) to authenticated;

revoke all on function public.delete_admin_shop_look(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.delete_admin_shop_look(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
