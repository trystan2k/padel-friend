-- PAF-311: the place requests page keeps answered requests, warns when a player can no longer be
-- added, and the invitation names who invited. Function bodies start from the live definitions
-- (pg_get_functiondef), so earlier text patches (provisional player, protected ids) are kept.
begin;

-- Whether an approval would be accepted for this requester. Shared by decide_match_registration
-- (which raises MATCH_REGISTRATION_REQUESTER_INELIGIBLE) and the request queue, so they cannot drift.
create function public.match_registration_requester_eligible(
  p_match_event_id uuid, p_user_id uuid, p_source public.match_registration_source
) returns boolean
language sql stable set search_path = '' as $$
  select (e.league_id is null or public.match_registration_is_member(e.community_id, p_user_id))
    and case when p_source = 'member'
      then public.match_registration_is_member(e.community_id, p_user_id)
      else c.visibility = 'public' end
  from public.match_events e
  join public.communities c on c.id = e.community_id
  where e.id = p_match_event_id;
$$;
revoke all on function public.match_registration_requester_eligible(uuid, uuid, public.match_registration_source)
  from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.decide_match_registration(p_match_event_id uuid, p_attempt_id uuid, p_decision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid(); v_event public.match_events%rowtype; v_row public.match_event_registrations%rowtype;
  v_attempt public.match_event_registration_attempts%rowtype; v_now timestamptz; v_order bigint; v_count integer;
  v_result jsonb; v_status public.match_registration_participation;
begin perform public.assert_actor_not_provisional();
  if v_actor is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then raise exception 'Authentication required' using errcode='28000'; end if;
   if p_attempt_id is null then raise exception 'Match registration attempt required' using errcode='22023'; end if;
   if p_decision is null or p_decision not in ('approve','reject') then raise exception 'Invalid registration decision' using errcode='22023'; end if;
  v_event:=public.lock_match_event_registration(p_match_event_id); perform public.assert_match_management_action_locked(p_match_event_id,'decision');
   if v_event.created_by<>v_actor then raise exception 'Registration decisions are creator-only' using errcode='42501'; end if; perform public.assert_match_event_active_locked(p_match_event_id);
  select * into v_attempt from public.match_event_registration_attempts where id=p_attempt_id and match_event_id=p_match_event_id;
  if not found then raise exception 'MATCH_REGISTRATION_NOT_FOUND' using errcode='P0001'; end if;
   if v_attempt.user_id=v_actor then raise exception 'Creator cannot decide their own registration' using errcode='42501'; end if;
  select * into v_row from public.match_event_registrations where id=v_attempt.registration_id;
  if v_row.current_attempt_id is distinct from p_attempt_id or v_attempt.ended_at is not null then
    raise exception 'MATCH_REGISTRATION_ALREADY_RESOLVED' using errcode='P0001'; end if;
  if v_attempt.outcome='accepted' and p_decision='approve' then
    return jsonb_build_object('event_id',p_match_event_id,'user_id',v_row.user_id,'lifecycle','accepted',
      'required_generation',v_row.required_generation,'confirmed_generation',v_row.confirmed_generation,'participation',v_row.participation_status,'accepted_order',v_attempt.accepted_order,'registration_source',v_attempt.registration_source,
      'approved_at',v_attempt.approved_at,'accepted_at',v_attempt.accepted_at,'replayed',true);
  end if;
  if v_attempt.outcome<>'pending' or v_row.lifecycle<>'pending' then raise exception 'MATCH_REGISTRATION_ALREADY_RESOLVED' using errcode='P0001'; end if;
  v_now:=clock_timestamp();
  if v_now>=v_event.registration_cutoff_at then raise exception 'MATCH_REGISTRATION_CLOSED' using errcode='P0001'; end if;
  if p_decision='approve' then
    if not public.match_registration_requester_eligible(p_match_event_id,v_row.user_id,v_row.registration_source) then
      raise exception 'MATCH_REGISTRATION_REQUESTER_INELIGIBLE' using errcode='P0001'; end if;
    select count(*) into v_count from public.match_event_registrations where match_event_id=p_match_event_id and lifecycle='accepted';
    if v_event.maximum_registrations is not null and v_count>=v_event.maximum_registrations then raise exception 'MATCH_REGISTRATION_FULL' using errcode='P0001'; end if;
    update public.match_event_registration_state set next_accepted_ordinal=next_accepted_ordinal+1 where match_event_id=p_match_event_id returning next_accepted_ordinal-1 into v_order;
     update public.match_event_registrations set lifecycle='accepted',accepted_at=v_now,approved_at=v_now,accepted_order=v_order,
       resolved_at=null,resolved_by=null where id=v_row.id;
    update public.match_event_registration_attempts set outcome='accepted',decided_at=v_now,actor_id=v_actor,
      accepted_at=v_now,approved_at=v_now,accepted_order=v_order where id=p_attempt_id;
    v_result:=public.reconcile_match_registration_participation(p_match_event_id,v_row.id);
    v_status:=(v_result->>'accepted_participation')::public.match_registration_participation;
    perform public.persist_notification(v_row.user_id,'match.registration_approved:'||v_row.id||':'||p_attempt_id,
      'match_registration_approved','matches','match_event',p_match_event_id,v_event.community_id);
    return jsonb_build_object('event_id',p_match_event_id,'user_id',v_row.user_id,'lifecycle','accepted','participation',v_status,
      'accepted_order',v_order,'registration_source',v_row.registration_source,'approved_at',v_now,'accepted_at',v_now,'replayed',false);
  end if;
  update public.match_event_registrations set lifecycle='rejected',resolved_at=v_now,resolved_by=v_actor where id=v_row.id;
  update public.match_event_registration_attempts set outcome='rejected',decided_at=v_now,actor_id=v_actor where id=p_attempt_id;
  perform public.persist_notification(v_row.user_id,'match.registration_rejected:'||v_row.id||':'||p_attempt_id,
    'match_registration_rejected','matches','match_event',p_match_event_id,v_event.community_id);
  return jsonb_build_object('event_id',p_match_event_id,'user_id',v_row.user_id,'lifecycle','rejected',
    'registration_source',v_row.registration_source,'resolved_at',v_now,'resolved_by',v_actor,'replayed',false);
end $function$;

-- `answered` holds at most 50 answers that needed the organizer (or expired waiting for one), newest
-- first: one row per player, from the current attempt. `approved_at` is set only by an approval, so it
-- separates those from direct joins. Leaving, removal and a missed reconfirmation set `ended_at`.
CREATE OR REPLACE FUNCTION public.list_match_event_registration_requests(p_match_event_id uuid)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := (select auth.uid());
  v_event public.match_events%rowtype;
begin perform public.assert_actor_not_provisional();
  if v_actor is null or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception using errcode = '28000', message = 'Authentication required';
  end if;
  select * into v_event from public.match_events e where e.id = p_match_event_id;
  if not found or v_event.created_by <> v_actor then
    return;
  end if;
  return query
  select jsonb_build_object(
    'event_id', v_event.id,
    'accepted_count', n.accepted_count,'reconfirmation_required_count',n.reconfirmation_required_count,
    'playing_count', n.playing_count,
    'reserve_count', n.reserve_count,
    'reserve_not_playing_count', n.reserve_not_playing_count,
    'maximum_registrations', v_event.maximum_registrations,
    'registration_cutoff_at', v_event.registration_cutoff_at,
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', privacy_internal.participant_ref(r.user_id, r.match_event_id),
        'attempt_id', pa.id,
        'display_name', p.display_name, 'is_provisional', coalesce(p.is_provisional, false),
        'display_level', g.display_level,
        'registration_source', r.registration_source,
        'requested_at', r.requested_at,
        'eligible', public.match_registration_requester_eligible(r.match_event_id, r.user_id, r.registration_source))
        order by r.requested_at, r.id)
      from public.match_event_registrations r
      left join public.player_profiles p on p.user_id = r.user_id
      left join public.global_player_ratings g on g.user_id = r.user_id
      left join lateral (
        select a.id from public.match_event_registration_attempts a
        where a.match_event_id = r.match_event_id and a.user_id = r.user_id and a.outcome = 'pending'
        order by a.requested_at desc, a.id desc limit 1) pa on true
      where r.match_event_id = v_event.id and r.lifecycle = 'pending'), '[]'::jsonb),
    'answered', coalesce((
      select jsonb_agg(jsonb_build_object(
        'attempt_id', d.attempt_id,
        'user_id', privacy_internal.participant_ref(d.user_id, v_event.id),
        'display_name', d.display_name, 'is_provisional', d.is_provisional,
        'display_level', d.display_level,
        'registration_source', d.registration_source,
        'requested_at', d.requested_at,
        'outcome', d.outcome,
        'decided_at', d.decided_at,
        'participation', d.participation_status,
        'group_number', case when d.participation_status = 'playing'
          then ((d.roster_position - 1) / 4) + 1 end,
        'reserve_position', case when d.participation_status <> 'playing'
          then d.roster_position - n.playing_count end)
        order by d.decided_at desc, d.attempt_id)
      from (
        select a.id as attempt_id, r.user_id, p.display_name,
          coalesce(p.is_provisional, false) as is_provisional, g.display_level,
          r.registration_source, r.requested_at, a.outcome,
          coalesce(a.decided_at, r.resolved_at, a.requested_at) as decided_at,
          -- Same source as list_match_event_registrations, so group and reserve place agree with it.
          q.participation_status, q.roster_position
        from public.match_event_registrations r
        join public.match_event_registration_attempts a on a.id = r.current_attempt_id
        left join public.player_profiles p on p.user_id = r.user_id
        left join public.global_player_ratings g on g.user_id = r.user_id
        left join public.match_registration_roster(v_event.id) q on q.registration_id = r.id
        where r.match_event_id = v_event.id and a.ended_at is null
          and ((a.outcome in ('rejected', 'expired') and a.accepted_at is null)
            or (a.outcome = 'accepted' and a.approved_at is not null))
          -- The match may have moved to a player who was approved.
          and r.user_id <> v_event.created_by
        order by decided_at desc, a.id
        limit 50) d), '[]'::jsonb))
  from public.match_registration_counts(v_event.id) n;
end $function$;

-- The inviter's name follows the list_match_events rule: profile name or null, never the id.
CREATE OR REPLACE FUNCTION public.get_my_match_invitation(p_match_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_result jsonb;
begin perform public.assert_actor_not_provisional();
  if auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  select jsonb_build_object('invitation_id', i.id, 'status', i.status,
    'effective_status', case when i.status = 'pending' and e.registration_cutoff_at <= now() then 'expired' else i.status::text end,
    'expires_at', e.registration_cutoff_at, 'responded_at', i.responded_at,
    'inviter_name', inviter.display_name,
    'ranked_members_only', e.league_id is not null and not public.match_registration_is_member(e.community_id, auth.uid()))
    into v_result from public.match_event_invites i join public.match_events e on e.id = i.match_event_id
    left join public.player_profiles inviter on inviter.user_id = i.invited_by
    where e.id = p_match_event_id and i.invitee_user_id = auth.uid() and public.can_read_match_event(e.id);
  return v_result;
end $function$;

revoke all on function public.decide_match_registration(uuid, uuid, text),
  public.list_match_event_registration_requests(uuid), public.get_my_match_invitation(uuid)
  from public, anon;
grant execute on function public.decide_match_registration(uuid, uuid, text),
  public.list_match_event_registration_requests(uuid), public.get_my_match_invitation(uuid)
  to authenticated;

commit;
