begin;

-- PAF-199: community_audit_log carries re-keyed (stable tombstone) ids in actor_user_id and details. Community admins read the
-- log through this definer RPC, which replaces them with scope-local references (one scope per community). The Data API
-- keeps only the non-identifying columns.
create function public.list_community_audit(p_community_id uuid, p_limit integer default 20, p_offset integer default 0)
returns table (id uuid, actor_user_id text, entity text, entity_id uuid, action text, details jsonb, occurred_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_actor_not_provisional();
  if (select auth.uid()) is null or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_community_id is null or not public.is_community_admin(p_community_id) then
    raise exception 'Not community admin' using errcode = 'PG001';
  end if;
  if p_limit is null or p_limit not between 1 and 500 or p_offset is null or p_offset not between 0 and 100000 then
    raise exception 'Invalid audit page' using errcode = '22023';
  end if;
  return query
    select a.id, privacy_internal.participant_ref(a.actor_user_id, a.community_id), a.entity, a.entity_id, a.action,
        privacy_internal.participant_json_ref(a.details, a.community_id), a.occurred_at
      from public.community_audit_log a
     where a.community_id = p_community_id
     order by a.occurred_at desc, a.id desc
     limit p_limit offset p_offset;
end $$;
revoke all on function public.list_community_audit(uuid, integer, integer) from public, anon;
grant execute on function public.list_community_audit(uuid, integer, integer) to authenticated, service_role;

-- The table-level SELECT grant cannot be narrowed by a column revoke: replace it by a column list without the identity columns.
revoke select on public.community_audit_log from anon, authenticated;
grant select (id, community_id, entity, entity_id, action, occurred_at) on public.community_audit_log to authenticated;

commit;
