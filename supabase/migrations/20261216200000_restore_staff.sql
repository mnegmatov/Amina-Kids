begin;
-- Recover missing archive rows only. Never grant access during migration.
with latest as (
  select distinct on (record_id) record_id,operation,before_values,happened_at
  from amina_staff.activity where entity='staff' order by record_id,id desc
)
insert into amina_staff.profiles(user_id,email,display_name,role,blocked_at,removed_at,valid_after)
select u.id,lower(u.email),a.before_values->>'display_name',a.before_values->>'role',
       a.happened_at,a.happened_at,clock_timestamp()
from latest a join auth.users u on u.id::text=a.record_id
where a.operation='delete' and a.before_values->>'role' in ('manager','seller')
  and u.email is not null and length(btrim(a.before_values->>'display_name')) between 1 and 100
  and not exists(select from public.admin_users where user_id=u.id)
on conflict do nothing;

create or replace function public.restore_staff(p_user uuid,p_email text,p_name text,p_role text)
returns void language plpgsql security definer set search_path=''
as $$
declare former amina_staff.profiles%rowtype;
begin
  if not amina_staff.has_access('staff') or p_user=auth.uid() then
    raise exception 'Недостаточно прав' using errcode='42501';
  end if;
  if coalesce(p_role,'') not in ('manager','seller') or length(btrim(coalesce(p_name,''))) not between 1 and 100 then
    raise exception 'Проверьте имя и роль' using errcode='22023';
  end if;
  select p.* into former from amina_staff.profiles p
    join auth.users u on u.id=p.user_id and lower(u.email)=lower(p.email)
    where p.user_id=p_user and lower(p.email)=lower(btrim(p_email))
      and p.removed_at is not null and p.blocked_at is not null and p.role in ('manager','seller')
    for update of p;
  if not found then raise exception 'Архивная запись не найдена' using errcode='22023'; end if;
  update amina_staff.profiles set display_name=btrim(p_name), role=p_role, removed_at=null,
    blocked_at=null, valid_after=clock_timestamp() where user_id=p_user;
  if p_role='manager' then
    insert into public.admin_users(user_id) values(p_user) on conflict do nothing;
  else
    delete from public.admin_users where user_id=p_user;
  end if;
  insert into amina_staff.activity(entity,record_id,actor_id,actor_name,operation,before_values,after_values)
    values('staff',p_user::text,auth.uid(),(select display_name from amina_staff.profiles where user_id=auth.uid()),
      'restore',jsonb_build_object('display_name',former.display_name,'role',former.role,'blocked',true),
      jsonb_build_object('display_name',btrim(p_name),'role',p_role,'blocked',false));
end $$;
revoke all on function public.restore_staff(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.restore_staff(uuid,text,text,text) to authenticated;
commit;
