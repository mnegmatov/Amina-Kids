begin;

create or replace function amina_staff.has_access(p_permission text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from amina_staff.profiles p
    where p.user_id = auth.uid() and p.blocked_at is null
      and case p_permission
        when 'staff' then p.role = 'owner'
        when 'owner' then p.role = 'owner'
        when 'catalog' then p.role in ('owner', 'manager')
        when 'orders' then p.role in ('owner', 'manager', 'seller')
        else false end
      and (
        (p.role = 'owner' and not exists (
          select 1 from auth.mfa_factors f where f.user_id = p.user_id and f.status = 'verified'
        ))
        or (
          (
            (p.role in ('manager','seller')
              and auth.jwt()->>'aal' = 'aal1'
              and (auth.jwt()->'amr') @> '[{"method":"password"}]'::jsonb
              and not exists (
                select 1 from auth.mfa_factors f where f.user_id=p.user_id and f.status='verified'
              ))
            or (auth.jwt()->>'aal' = 'aal2' and exists (
              select 1 from auth.mfa_factors f
              where f.user_id = p.user_id and f.status = 'verified' and f.factor_type = 'totp'
            ))
          )
          and exists (
            select 1 from auth.sessions s
            where s.id::text = auth.jwt()->>'session_id' and s.user_id = p.user_id
              and s.created_at >= p.valid_after
          )
        )
      )
  );
$$;

commit;
