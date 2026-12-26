begin;

-- Keep the identity for attribution, including the journal's employee filter.
alter table amina_staff.profiles add column removed_at timestamptz,
  add constraint removed_staff_blocked check (removed_at is null or (role <> 'owner' and blocked_at is not null));

create function public.remove_staff(p_user uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare former amina_staff.profiles%rowtype;
begin
  if not amina_staff.has_access('staff') or p_user = auth.uid() then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  select * into former from amina_staff.profiles
    where user_id=p_user and role in ('manager','seller') and removed_at is null for update;
  if not found then raise exception 'Сотрудник не найден' using errcode = '22023'; end if;

  update amina_staff.profiles set removed_at=now(), blocked_at=coalesce(blocked_at,now()),
    valid_after=clock_timestamp() where user_id=p_user;
  delete from public.admin_users where user_id=p_user;
  insert into amina_staff.activity(entity,record_id,actor_id,actor_name,operation,before_values)
    values ('staff',p_user::text,auth.uid(),(select display_name from amina_staff.profiles where user_id=auth.uid()),
      'delete',jsonb_build_object('display_name',former.display_name,'role',former.role,'blocked',former.blocked_at is not null));
end $$;
revoke all on function public.remove_staff(uuid) from public, anon, authenticated;
grant execute on function public.remove_staff(uuid) to authenticated;

create or replace function public.update_staff(p_user uuid,p_name text,p_role text,p_blocked boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  former amina_staff.profiles%rowtype;
  next_name text;
  next_role text;
  next_blocked boolean;
begin
  if not amina_staff.has_access('staff') or (p_role is not null and p_role not in ('manager','seller')) then
    raise exception 'Недостаточно прав' using errcode = '42501';
  end if;
  select * into former from amina_staff.profiles where user_id=p_user and role<>'owner' and removed_at is null for update;
  if not found then raise exception 'Сотрудник не найден' using errcode = '22023'; end if;
  next_name := coalesce(btrim(p_name), former.display_name);
  next_role := coalesce(p_role, former.role);
  next_blocked := coalesce(p_blocked, former.blocked_at is not null);
  update amina_staff.profiles set display_name=next_name, role=next_role,
    blocked_at=case when next_blocked then coalesce(former.blocked_at,clock_timestamp()) end,
    valid_after=case when (former.blocked_at is not null) <> next_blocked then clock_timestamp() else former.valid_after end
  where user_id=p_user;
  if next_role='manager' and not next_blocked then
    insert into public.admin_users(user_id) values(p_user) on conflict do nothing;
  else
    delete from public.admin_users where user_id=p_user;
  end if;
  insert into amina_staff.activity(entity,record_id,actor_id,actor_name,operation,before_values,after_values)
  values('staff',p_user::text,auth.uid(),(select display_name from amina_staff.profiles where user_id=auth.uid()),'update',
    jsonb_build_object('display_name',former.display_name,'role',former.role,'blocked',former.blocked_at is not null),
    jsonb_build_object('display_name',next_name,'role',next_role,'blocked',next_blocked));
end $$;
commit;
