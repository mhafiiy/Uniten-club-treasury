-- Proposed only. Review and test before applying.
begin;
create function public.assign_treasury_member(p_email text, p_club_id uuid, p_role public.user_role)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
begin
  return private.assign_treasury_member_internal(p_email,p_club_id,p_role);
end;
$$;
create function private.assign_treasury_member_internal(p_email text,p_club_id uuid,p_role public.user_role)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  target_user uuid;
  membership_id uuid;
begin
  if auth.uid() is null or not coalesce(private.is_treasury_admin(),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  if p_role is null or p_role not in ('treasurer','auditor','viewer') or p_club_id is null then
    raise exception 'Invalid assignment' using errcode='22023';
  end if;
  select id into strict target_user from auth.users
    where lower(email)=lower(btrim(p_email)) and email_confirmed_at is not null
      and lower(email) like '%@student.uniten.edu.my';
  if exists (select 1 from public.members where user_id=target_user and role='admin') then
    raise exception 'Administrator membership is managed separately' using errcode='22023';
  end if;
  insert into public.members(user_id,club_id,role)
    values(target_user,p_club_id,p_role) returning id into membership_id;
  insert into public.audit_log(table_name,row_id,action,new_data,user_id)
    values('members',membership_id,'INSERT',
      jsonb_build_object('user_id',target_user,'club_id',p_club_id,'role',p_role),auth.uid());
  return membership_id;
end;
$$;
revoke all on function public.assign_treasury_member(text,uuid,public.user_role) from public,anon,authenticated;
revoke all on function private.assign_treasury_member_internal(text,uuid,public.user_role) from public,anon,authenticated;
grant execute on function public.assign_treasury_member(text,uuid,public.user_role) to authenticated;
grant execute on function private.assign_treasury_member_internal(text,uuid,public.user_role) to authenticated;
commit;
