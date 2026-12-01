-- Proposed only; review and test before activation.
begin;
create function private.list_treasury_members_internal()
returns table(membership_id uuid,club_id uuid,email text,role public.user_role)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not coalesce(private.is_treasury_admin(),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  return query select m.id,m.club_id,u.email::text,m.role
  from public.members m join auth.users u on u.id=m.user_id
  where m.club_id is not null and m.role in ('treasurer','auditor','viewer')
  order by u.email,m.id;
end;
$$;
create function public.list_treasury_members()
returns table(membership_id uuid,club_id uuid,email text,role public.user_role)
language sql stable security invoker set search_path = ''
as $$ select * from private.list_treasury_members_internal(); $$;
revoke all on function private.list_treasury_members_internal() from public,anon,authenticated;
revoke all on function public.list_treasury_members() from public,anon,authenticated;
grant execute on function private.list_treasury_members_internal() to authenticated;
grant execute on function public.list_treasury_members() to authenticated;
commit;
