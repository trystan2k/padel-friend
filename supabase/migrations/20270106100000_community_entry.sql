-- PAF-342: one status for a community invitation, request and membership.
--
-- New functions and body-only replacements, so the Worker deployed before this migration keeps
-- working. The replaced bodies start from the live definitions; signatures, results, errors and
-- grants do not change.

-- The accept rules of one invitation, shared by the three accept functions. Internal only: the caller
-- has already tied the invitation to `p_actor`. The row lock makes a second tap or device wait for the
-- first; with `p_repeatable` it then answers with the membership the first one created.
create function public.redeem_community_invitation(
  p_invitation_id uuid, p_actor uuid, p_repeatable boolean
)
returns table (community_id uuid, status public.community_membership_status)
language plpgsql security definer set search_path = '' as $$
declare
  v_invitation public.community_invitations%rowtype;
  v_policy public.community_join_policy;
  v_now timestamptz;
  v_constraint text;
begin
  select i.* into v_invitation from public.community_invitations i
    where i.id = p_invitation_id for update;
  if not found then
    raise exception 'Invalid invitation' using errcode = 'PJ001';
  end if;
  v_now := pg_catalog.clock_timestamp();
  if v_invitation.redeemed_at is not null then
    if p_repeatable then
      return query select m.community_id, m.status from public.community_members m
        where m.community_id = v_invitation.community_id and m.user_id = p_actor
          and m.valid_from <= v_now and (m.valid_until is null or m.valid_until > v_now)
        order by m.valid_from desc limit 1;
      if found then return; end if;
    end if;
    raise exception 'Invitation already used' using errcode = 'PJ003';
  end if;
  if v_invitation.revoked_at is not null then
    raise exception 'Invitation revoked' using errcode = 'PJ004';
  end if;
  if v_invitation.expires_at <= v_now then
    raise exception 'Invitation expired' using errcode = 'PJ002';
  end if;

  select c.join_policy into v_policy from public.communities c
    where c.id = v_invitation.community_id and c.visibility = 'private' for share;
  if not found then
    raise exception 'Community not eligible' using errcode = 'PJ007';
  end if;
  if exists (select 1 from public.community_members m
    where m.community_id = v_invitation.community_id and m.user_id = p_actor
      and m.valid_until is null) then
    raise exception 'Already member or pending' using errcode = 'PJ006';
  end if;
  if exists (select 1 from public.community_members m
    where m.community_id = v_invitation.community_id and m.user_id = p_actor
      and m.status = 'inactive') then
    raise exception 'Membership is inactive' using errcode = 'PJ008';
  end if;

  begin
    insert into public.community_members (community_id, user_id, role, status)
      values (v_invitation.community_id, p_actor, 'member',
        case when v_policy = 'instant' then 'active' else 'pending' end::public.community_membership_status);
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'community_members_open' then
      raise exception 'Already member or pending' using errcode = 'PJ006';
    end if;
    raise;
  end;
  update public.community_invitations i set redeemed_at = v_now where i.id = v_invitation.id;
  return query select v_invitation.community_id,
    case when v_policy = 'instant' then 'active' else 'pending' end::public.community_membership_status;
end;
$$;
revoke all on function public.redeem_community_invitation(uuid, uuid, boolean)
  from public, anon, authenticated;

create or replace function public.accept_community_invitation(p_token text)
returns table (community_id uuid, status public.community_membership_status)
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_invitation public.community_invitations%rowtype;
begin perform public.assert_actor_not_provisional();
  if v_actor is null or coalesce((select auth.jwt()->>'is_anonymous'), 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid invitation' using errcode = 'PJ001';
  end if;

  select i.* into v_invitation from public.community_invitations i
    where i.token_hash = pg_catalog.encode(extensions.digest(p_token, 'sha256'), 'hex');
  if not found then
    raise exception 'Invalid invitation' using errcode = 'PJ001';
  end if;
  if v_invitation.invitee_user_id <> v_actor then
    raise exception 'Invitation not for user' using errcode = 'PJ005';
  end if;
  -- A used token stays an error.
  return query select r.community_id, r.status
    from public.redeem_community_invitation(v_invitation.id, v_actor, false) r;
end;
$$;

create or replace function public.accept_my_notification_invitation(p_notification_id uuid)
returns table (community_id uuid, status public.community_membership_status)
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_n public.notifications%rowtype;
  v_invitation_id uuid;
begin perform public.assert_actor_not_provisional();
  if v_actor is null or coalesce((select auth.jwt()->>'is_anonymous'), 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  select n.* into v_n from public.notifications n
    where n.id = p_notification_id and n.recipient_user_id = v_actor;
  if not found then
    raise exception 'Notification unavailable' using errcode = '42501';
  end if;
  if v_n.kind <> 'community_invitation' or v_n.target_type <> 'community_invitation' then
    raise exception 'Invalid invitation' using errcode = 'PJ001';
  end if;
  select i.id into v_invitation_id from public.community_invitations i
    where i.id = v_n.target_id and i.invitee_user_id = v_actor and i.community_id = v_n.community_id;
  if not found then
    raise exception 'Invalid invitation' using errcode = 'PJ001';
  end if;
  return query select r.community_id, r.status
    from public.redeem_community_invitation(v_invitation_id, v_actor, true) r;
end;
$$;

-- The same acceptance without a notification.
create function public.accept_my_community_invitation(p_community_id uuid)
returns table (community_id uuid, status public.community_membership_status)
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_invitation_id uuid;
begin
  if v_actor is null or coalesce((select auth.jwt()->>'is_anonymous'), 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform public.assert_actor_not_provisional();

  -- The open invitation when there is one, else the latest, so a second call finds the used one.
  select i.id into v_invitation_id from public.community_invitations i
    where i.community_id = p_community_id and i.invitee_user_id = v_actor
    order by (i.redeemed_at is null and i.revoked_at is null) desc, i.created_at desc, i.id desc
    limit 1;
  if not found then
    raise exception 'Invalid invitation' using errcode = 'PJ001';
  end if;
  return query select r.community_id, r.status
    from public.redeem_community_invitation(v_invitation_id, v_actor, true) r;
end;
$$;
revoke all on function public.accept_my_community_invitation(uuid) from public, anon, authenticated;
grant execute on function public.accept_my_community_invitation(uuid) to authenticated;

-- Exactly one row about the caller and one community. Current state wins over history: active, then
-- waiting, then invited, then declined. `unavailable` carries nothing, so an unknown id and a private
-- community without a relation answer alike.
create function public.get_my_community_entry(p_community_id uuid)
returns table (
  state text,
  name text,
  visibility public.community_visibility,
  join_policy public.community_join_policy,
  member_count integer,
  inviter_name text,
  expires_at timestamptz,
  requested_at timestamptz,
  via_invitation boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_community public.communities%rowtype;
  v_member public.community_members%rowtype;
  v_invitation public.community_invitations%rowtype;
  v_issuer uuid;
  v_via boolean;
begin
  if v_actor is null or coalesce((select auth.jwt()->>'is_anonymous'), 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform public.assert_actor_not_provisional();

  select c.* into v_community from public.communities c where c.id = p_community_id;

  -- The latest membership interval. An open one always starts after every closed one.
  select m.* into v_member from public.community_members m
    where m.community_id = p_community_id and m.user_id = v_actor
    order by (m.valid_until is null) desc, m.valid_from desc, m.id desc
    limit 1;

  -- The invitation that created this interval, when one did. A declined interval is the latest
  -- one, so an invitation redeemed since it started is its own too.
  select i.issued_by into v_issuer from public.community_invitations i
    where i.community_id = p_community_id and i.invitee_user_id = v_actor
      and i.redeemed_at >= v_member.valid_from
    order by i.redeemed_at desc limit 1;
  v_via := found;

  if v_member.valid_until is null and v_member.status in ('active', 'pending') then
    if v_member.status = 'active' and v_member.valid_from <= now() then
      return query select 'active', v_community.name, null::public.community_visibility,
        null::public.community_join_policy, null::integer,
        public.community_inviter_name(v_issuer), null::timestamptz, null::timestamptz,
        v_via;
      return;
    end if;
    if v_member.status = 'pending' then
      return query select 'waiting', v_community.name, v_community.visibility,
        null::public.community_join_policy, null::integer, null::text, null::timestamptz,
        v_member.valid_from, v_via;
      return;
    end if;
  end if;

  -- Only an invitation that accepting would take: the same rules as `list_my_communities`.
  select i.* into v_invitation from public.community_invitations i
    where i.community_id = p_community_id and i.invitee_user_id = v_actor
      and i.redeemed_at is null and i.revoked_at is null and i.expires_at > now();
  if found and v_community.visibility = 'private' and v_community.archived_at is null
    and not exists (select 1 from public.community_members m
      where m.community_id = p_community_id and m.user_id = v_actor
        and (m.valid_until is null or m.status = 'inactive')) then
    return query select 'invited', v_community.name, v_community.visibility,
      v_community.join_policy,
      (select count(*)::integer from public.community_members m
        where m.community_id = p_community_id and m.status = 'active' and m.valid_until is null
          and m.valid_from <= now()),
      public.community_inviter_name(v_invitation.issued_by), v_invitation.expires_at,
      null::timestamptz, null::boolean;
    return;
  end if;

  -- Declined: a request never approved that somebody else closed. A withdrawn request, and one
  -- whose actor is unknown, is not told apart from no relation.
  if v_member.status = 'inactive' and v_member.activated_at is null
    and exists (select 1 from public.community_audit_log a
      where a.community_id = p_community_id and a.entity = 'community_members'
        and a.entity_id = v_member.id and a.action = 'UPDATE' and a.details->>'status' = 'inactive'
        and a.actor_user_id <> v_actor) then
    return query select 'declined', v_community.name, null::public.community_visibility,
      null::public.community_join_policy, null::integer, null::text, null::timestamptz,
      null::timestamptz, v_via;
    return;
  end if;

  return query select 'unavailable', null::text, null::public.community_visibility,
    null::public.community_join_policy, null::integer, null::text, null::timestamptz,
    null::timestamptz, null::boolean;
end;
$$;
revoke all on function public.get_my_community_entry(uuid) from public, anon, authenticated;
grant execute on function public.get_my_community_entry(uuid) to authenticated;

-- Which community a notification of the entry screens is about. Null for anything else, so a foreign
-- and a missing notification answer alike.
create function public.get_my_notification_community(p_notification_id uuid)
returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or coalesce((select auth.jwt()->>'is_anonymous'), 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform public.assert_actor_not_provisional();

  return (select n.community_id from public.notifications n
    where n.id = p_notification_id and n.recipient_user_id = v_actor
      and n.kind in ('community_invitation', 'community_membership_approved',
        'community_membership_denied'));
end;
$$;
revoke all on function public.get_my_notification_community(uuid) from public, anon, authenticated;
grant execute on function public.get_my_notification_community(uuid) to authenticated;

-- A request the player withdraws is not a declined one.
create or replace function public.notify_community_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_key text;
  v_kind text;
begin
  if privacy_internal.erasure_active() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if new.status is not distinct from old.status then
    return new;
  end if;

  if old.status = 'pending' and new.status = 'active' then
    v_event_key := 'community.membership_approved:' || new.id::text;
    v_kind := 'community_membership_approved';
  elsif old.status = 'pending' and new.status = 'inactive'
    and (select auth.uid()) is not null
    and (select auth.uid()) <> new.user_id then
    v_event_key := 'community.membership_denied:' || new.id::text;
    v_kind := 'community_membership_denied';
  elsif old.status = 'active' and new.status = 'inactive'
    and (select auth.uid()) is not null
    and (select auth.uid()) <> new.user_id then
    v_event_key := 'community.membership_removed:' || new.id::text;
    v_kind := 'community_membership_removed';
  else
    return new;
  end if;

  perform public.persist_notification(
    p_recipient_user_id := new.user_id,
    p_event_key := v_event_key,
    p_kind := v_kind,
    p_category := 'community',
    p_target_type := 'community_membership',
    p_target_id := new.id,
    p_community_id := new.community_id
  );
  return new;
end;
$$;

-- Archived communities refuse a join, so discovery does not offer them.
create or replace function public.public_community_discovery()
returns table (
  id uuid, name text, description text, logo_path text, city_label text,
  visibility public.community_visibility, join_policy public.community_join_policy,
  created_at timestamptz, updated_at timestamptz, member_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin perform public.assert_actor_not_provisional();
  if auth.uid() is null or coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  return query
  select c.id, c.name, c.description, c.logo_path, c.city_label,
         c.visibility, c.join_policy, c.created_at, c.updated_at,
         coalesce(count(m.id), 0)::bigint
  from public.communities as c
  left join public.community_members as m
    on m.community_id = c.id and m.status = 'active' and m.valid_until is null
  where c.visibility = 'public' and c.archived_at is null
  group by c.id;
end;
$$;
