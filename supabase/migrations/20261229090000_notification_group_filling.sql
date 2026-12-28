-- PAF-410: notification data to tell a group that is still filling from a true reserve queue.
-- Replaced functions start from their live definitions (pg_get_functiondef). The rule itself stays
-- in TypeScript; these functions only add the raw numbers.

-- The context also returns the event maximum (null means no maximum).
drop function public.get_my_match_notification_contexts(uuid[]);
create function public.get_my_match_notification_contexts(p_notification_ids uuid[])
returns table(notification_id uuid, match_event_id uuid, event_status text, creator_display_name text, scheduled_at timestamp with time zone, timezone text, venue text, event_type public.match_event_type, playing_count integer, reserve_count integer, reserve_not_playing_count integer, accepted_count integer, reconfirmation_required_count integer, price_minor bigint, currency text, requester_display_name text, caller_participation public.match_registration_participation, caller_accepted_order bigint, caller_roster_position integer, registration_attempt_id uuid, registration_status text, can_decide boolean, maximum_registrations integer)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin perform public.assert_actor_not_provisional();
  if auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then raise exception 'Authentication required' using errcode='28000'; end if;
  if coalesce(cardinality(p_notification_ids),0)>50 then raise exception 'Page too large' using errcode='22023'; end if;
  return query select n.id,e.id,e.status,p.display_name,e.starts_at,e.timezone,e.venue_name,e.event_type,
    c.playing_count,c.reserve_count,c.reserve_not_playing_count,c.accepted_count,c.reconfirmation_required_count,e.price_minor,e.currency,
    rq.display_name,cr.participation_status,cr.accepted_order,cr.roster_position,
    d.attempt_id,d.status,case when d.attempt_id is not null then d.status='pending' and ra.user_id<>auth.uid() end,
    e.maximum_registrations
  from public.notifications n
  join public.match_events e on e.id=n.target_id and e.community_id is not distinct from n.community_id
  left join public.player_profiles p on p.user_id=e.created_by
  cross join lateral public.match_registration_counts(e.id) c
  left join public.match_event_registration_attempts ra on ra.id=(
    case when n.kind='match_registration_requested'
      and n.event_key ~ '^match\.registration_requested:[0-9a-fA-F-]{36}:[0-9a-fA-F-]{36}$'
      then split_part(n.event_key,':',3)::uuid end) and ra.match_event_id=e.id
  left join public.player_profiles rq on rq.user_id=ra.user_id
  -- Only the current organizer learns the attempt and its state; decide_match_registration
  -- stays the only write.
  left join lateral (select ra.id as attempt_id,
      case when ra.outcome='accepted' then 'accepted' when ra.outcome='rejected' then 'rejected'
        when ra.outcome='pending' and ra.ended_at is null and exists(
          select 1 from public.match_event_registrations r
          join public.match_event_registration_state s on s.match_event_id=r.match_event_id
          where r.id=ra.registration_id and r.current_attempt_id=ra.id and r.lifecycle='pending'
            and e.status<>'cancelled' and s.results_protected_at is null and s.cutoff_processed_at is null
            and e.starts_at>pg_catalog.clock_timestamp()
            and e.registration_cutoff_at>pg_catalog.clock_timestamp()) then 'pending'
        else 'closed' end as status
    where ra.id is not null and e.created_by=auth.uid()) d on true
  left join lateral (select q.participation_status,q.accepted_order,q.roster_position
    from public.match_registration_roster(e.id) q where q.user_id=auth.uid()) cr on true
  where n.id=any(coalesce(p_notification_ids,'{}'::uuid[])) and n.recipient_user_id=auth.uid()
    and n.category='matches' and n.target_type='match_event'
    and n.kind in ('match_event_published','match_event_invitation','match_registration_requested','match_registration_approved','match_registration_rejected','match_registration_playing','match_registration_reserve','match_registration_promoted','match_registration_quartet_complete','match_registration_expired','match_registration_not_playing','match_invitation_accepted','match_invitation_declined','match_invitation_expired','match_registration_withdrawn','match_registration_removed','match_registration_group_changed','match_event_ownership_transferred','match_event_cancelled','match_event_updated','match_reconfirmation_required','match_registration_reconfirmed','match_reconfirmation_expired')
    and public.can_read_match_event(e.id);
end $function$;

revoke all on function public.get_my_match_notification_contexts(uuid[]) from public, anon;
grant execute on function public.get_my_match_notification_contexts(uuid[]) to authenticated, service_role;

-- Same as the previous definition. A reserve notice also returns the playing count and maximum
-- while the event is open and registration has not closed. `create or replace` keeps the grants.
create or replace function public.prepare_notification_push(p_notification_id uuid, p_subscription_id uuid, p_claim_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_job public.notification_push_jobs; v_sub public.push_subscriptions; v_n public.notifications; v_d public.notification_push_deliveries; v_allowed boolean; v_subject uuid; v_seats jsonb;
begin
  select * into v_job from public.notification_push_jobs j where j.notification_id = p_notification_id
    and j.status = 'leased' and j.claim_token = p_claim_token and j.lease_expires_at > now() for update;
  if not found then return null; end if;
  select * into v_d from public.notification_push_deliveries d where d.notification_id = p_notification_id and d.subscription_id = p_subscription_id and d.status = 'pending' and d.next_attempt_at <= now() for update;
  if not found then return null; end if;
  select * into v_n from public.notifications where id = p_notification_id;
  -- The pause is re-checked right before the vendor call: an admission that predates the freeze must not send.
  if privacy_internal.producer_paused(v_n.recipient_user_id) then
    update public.notification_push_deliveries set status = 'skipped', updated_at = now() where notification_id = p_notification_id and subscription_id = p_subscription_id;
    return null;
  end if;
  select * into v_sub from public.push_subscriptions where id = p_subscription_id;
  select p.push_enabled and case v_n.category
      when 'community' then p.push_community
      when 'matches' then case when v_n.kind = 'match_registration_requested' then p.push_requests else p.push_matches end
      when 'results' then p.push_results
      when 'rankings' then p.push_rankings
      when 'leagues' then p.push_leagues
      else false
    end
    into v_allowed from public.notification_preferences p where p.user_id = v_n.recipient_user_id;
  if not coalesce(v_allowed, false) or v_sub.retired_at is not null or v_sub.user_id <> v_n.recipient_user_id
    or v_sub.created_at <> v_d.enrollment_created_at or v_sub.created_at > v_n.created_at
    or (v_sub.expires_at is not null and v_sub.expires_at <= now()) then
    update public.notification_push_deliveries set status = 'skipped', updated_at = now() where notification_id = p_notification_id and subscription_id = p_subscription_id;
    return null;
  end if;
  if v_d.attempt_count >= 6 or v_n.created_at <= now() - interval '24 hours' then
    update public.notification_push_deliveries set status = 'exhausted', updated_at = now() where notification_id = p_notification_id and subscription_id = p_subscription_id;
    return null;
  end if;
  update public.notification_push_deliveries set attempt_count = attempt_count + 1, updated_at = now() where notification_id = p_notification_id and subscription_id = p_subscription_id;
  -- A reminder shares its subject with the review request, so the later push replaces the earlier one.
  if v_n.kind in ('result_review_needed', 'result_deadline_reminder') then
    select l.proposal_id into v_subject from public.notification_result_links l where l.notification_id = v_n.id;
  end if;
  if v_n.kind = 'match_registration_reserve' then
    select jsonb_build_object('playing_count', c.playing_count, 'maximum_registrations', e.maximum_registrations)
      into v_seats
      from public.match_events e cross join lateral public.match_registration_counts(e.id) c
      where e.id = v_n.target_id and e.status = 'open' and e.registration_cutoff_at > now();
  end if;
  return jsonb_build_object('subscription', to_jsonb(v_sub), 'category', v_n.category, 'kind', v_n.kind,
    'subject', v_subject, 'attempt', v_d.attempt_count + 1) || coalesce(v_seats, '{}'::jsonb);
end;
$function$;
