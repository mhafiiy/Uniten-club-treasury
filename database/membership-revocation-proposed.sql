-- Proposed only; apply after review and rollback tests.
begin;
create function private.change_treasury_membership_internal(p_id uuid,p_role public.user_role,p_remove boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare previous public.members%rowtype;
declare updated public.members%rowtype;
begin
  if auth.uid() is null or not coalesce(private.is_treasury_admin(),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  select * into strict previous from public.members where id=p_id for update;
  if previous.club_id is null or previous.role not in ('treasurer','auditor','viewer') then
    raise exception 'Protected membership' using errcode='42501';
  end if;
  if p_remove is true then
    delete from public.members where id=p_id;
    insert into public.audit_log(table_name,row_id,action,old_data,user_id)
     values('members',p_id,'DELETE',to_jsonb(previous),auth.uid());
  elsif p_remove is false and p_role in ('treasurer','auditor','viewer') then
    if previous.role=p_role then return; end if;
    update public.members set role=p_role where id=p_id returning * into updated;
    insert into public.audit_log(table_name,row_id,action,old_data,new_data,user_id)
     values('members',p_id,'UPDATE',to_jsonb(previous),to_jsonb(updated),auth.uid());
  else
    raise exception 'Invalid membership change' using errcode='22023';
  end if;
end;
$$;
create function public.change_treasury_membership(p_id uuid,p_role public.user_role,p_remove boolean)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.change_treasury_membership_internal(p_id,p_role,p_remove);
end;
$$;
revoke all on function private.change_treasury_membership_internal(uuid,public.user_role,boolean) from public,anon,authenticated;
revoke all on function public.change_treasury_membership(uuid,public.user_role,boolean) from public,anon,authenticated;
grant execute on function private.change_treasury_membership_internal(uuid,public.user_role,boolean) to authenticated;
grant execute on function public.change_treasury_membership(uuid,public.user_role,boolean) to authenticated;
commit;
