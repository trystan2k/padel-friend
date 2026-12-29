-- PAF-410: a reserve notice sent after its recipient has moved up must not still read as reserve.
-- Same as the previous definition (20261229090000). A reserve notice also returns the recipient's
-- current place (null when they are no longer on the roster). The title is chosen in TypeScript and
-- the value never enters the push payload. `create or replace` keeps the owner and grants.
create or replace function public.prepare_notification_push(p_notification_id uuid, p_subscription_id uuid, p_claim_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_job public.notification_push_jobs; v_sub public.push_subscriptions; v_n public.notifications; v_d public.notification_push_deliveries; v_allowed boolean; v_subject uuid; v_seats jsonb; v_place jsonb;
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
    -- The same roster the inbox reads: it stays 'playing' after the cutoff and is empty once cancelled.
    v_place := jsonb_build_object('caller_participation',
      (select r.participation_status from public.match_registration_roster(v_n.target_id) r
        where r.user_id = v_n.recipient_user_id));
  end if;
  return jsonb_build_object('subscription', to_jsonb(v_sub), 'category', v_n.category, 'kind', v_n.kind,
    'subject', v_subject, 'attempt', v_d.attempt_count + 1) || coalesce(v_seats, '{}'::jsonb)
    || coalesce(v_place, '{}'::jsonb);
end;
$function$;
