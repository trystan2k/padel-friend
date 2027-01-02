-- PAF-341: the communities that concern the caller, and the numbers of one community's overview.
--
-- Both public functions are definer readers that name private communities, so every row is tied to
-- auth.uid(): the caller's own membership or the caller's own invitation. New functions only, so the
-- Worker deployed before this migration keeps working.

-- Name of the account that sent a community invitation. Internal only: `issued_by` stays closed to
-- `authenticated`. Null for a withdrawn or missing account.
create function public.community_inviter_name(p_issued_by uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.display_name from public.player_profiles p
    where p.user_id = p_issued_by and not public.is_withdrawn_participant(p.user_id);
$$;
revoke all on function public.community_inviter_name(uuid) from public, anon, authenticated;

-- One row per community: membership, pending request or invitation the caller could accept now.
-- The three cannot meet: at most one membership interval is open, and an invitation is listed only
-- without any open or inactive one (accepting would answer PJ006 or PJ008).
create function public.list_my_communities()
returns table (
  community_id uuid,
  name text,
  relation text,
  role public.community_member_role,
  member_count integer,
  pending_count integer,
  inviter_name text,
  since timestamptz,
  expires_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_rows integer;
begin
  if v_actor is null or coalesce((select auth.jwt()->>'is_anonymous'), 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform public.assert_actor_not_provisional();

  return query
  with mine as (
    select m.community_id as id,
      case when m.status = 'active' then 'member' else 'requested' end as relation,
      case when m.status = 'active' then m.role end as role,
      null::uuid as issued_by,
      case when m.status = 'pending' then m.valid_from end as since,
      null::timestamptz as expires_at
    from public.community_members m
    where m.user_id = v_actor and m.valid_until is null
      and (m.status = 'pending' or (m.status = 'active' and m.valid_from <= now()))
    union all
    select i.community_id, 'invited', null, i.issued_by, i.created_at, i.expires_at
    from public.community_invitations i
    join public.communities p on p.id = i.community_id
    where i.invitee_user_id = v_actor and i.redeemed_at is null and i.revoked_at is null
      and i.expires_at > now() and p.visibility = 'private' and p.archived_at is null
      and not exists (select 1 from public.community_members m
        where m.community_id = i.community_id and m.user_id = v_actor
          and (m.valid_until is null or m.status = 'inactive'))
  )
  select c.id, c.name, x.relation, x.role,
    case when x.relation = 'member' then (
      select count(*)::integer from public.community_members m
      where m.community_id = c.id and m.status = 'active' and m.valid_until is null
        and m.valid_from <= now()) end,
    -- The same rows as the pending list of `search_community_members`.
    case when x.role = 'admin' then (
      select count(*)::integer from public.community_members m
      join public.player_profiles p on p.user_id = m.user_id
      where m.community_id = c.id and m.status = 'pending' and m.valid_until is null) end,
    case when x.relation = 'invited' then public.community_inviter_name(x.issued_by) end,
    x.since, x.expires_at
  from mine x
  join public.communities c on c.id = x.id
  -- The app's switcher order (`sortCommunities`): lower-cased name by code point, then id.
  order by pg_catalog.lower(c.name) collate "C", c.id
  limit 501;

  get diagnostics v_rows = row_count;
  if v_rows > 500 then
    raise exception 'MY_COMMUNITIES_LIMIT' using errcode = '54000';
  end if;
end;
$$;
revoke all on function public.list_my_communities() from public, anon, authenticated;
grant execute on function public.list_my_communities() to authenticated;

-- One row for an active member, none for everybody else.
create function public.get_community_overview(p_community_id uuid)
returns table (
  name text,
  description text,
  city_label text,
  visibility public.community_visibility,
  join_policy public.community_join_policy,
  role public.community_member_role,
  member_count integer,
  active_this_week integer,
  upcoming_count integer,
  pending_count integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_role public.community_member_role;
begin
  if v_actor is null or coalesce((select auth.jwt()->>'is_anonymous'), 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform public.assert_actor_not_provisional();

  select m.role into v_role from public.community_members m
    where m.community_id = p_community_id and m.user_id = v_actor and m.status = 'active'
      and m.valid_until is null and m.valid_from <= now();
  if not found then
    return;
  end if;

  return query
  select c.name, c.description, c.city_label, c.visibility, c.join_policy, v_role,
    (select count(*)::integer from public.community_members m
      where m.community_id = c.id and m.status = 'active' and m.valid_until is null
        and m.valid_from <= now()),
    -- Current members who played a confirmed result in the last 168 hours. Hours, not days, so a
    -- clock change does not move the window.
    (select count(distinct f.user_id)::integer from public.statistics_participant_facts f
      where f.community_id = c.id and f.played_at > now() - interval '168 hours'
        and f.played_at <= now()
        and exists (select 1 from public.community_members m
          where m.community_id = c.id and m.user_id = f.user_id and m.status = 'active'
            and m.valid_until is null and m.valid_from <= now())),
    -- The `available` rule of `list_match_events`, without filters. Change both together.
    (select count(*)::integer from public.match_events e
      where e.community_id = c.id and e.status = 'open' and e.visibility = 'community_open'
        and e.starts_at > now() and e.registration_cutoff_at > now()
        and (e.maximum_registrations is null or e.maximum_registrations >
          (select n.accepted_count from public.match_registration_counts(e.id, now()) n))
        and public.can_read_match_event(e.id)),
    case when v_role = 'admin' then (
      select count(*)::integer from public.community_members m
      join public.player_profiles p on p.user_id = m.user_id
      where m.community_id = c.id and m.status = 'pending' and m.valid_until is null) end
  from public.communities c
  where c.id = p_community_id;
end;
$$;
revoke all on function public.get_community_overview(uuid) from public, anon, authenticated;
grant execute on function public.get_community_overview(uuid) to authenticated;
