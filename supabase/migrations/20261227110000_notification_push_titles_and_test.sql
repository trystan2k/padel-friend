-- Per-kind push titles and a self-service test push (PAF-283).

-- Times of the caller's recent test pushes, for the limit. One row per user, so a row lock makes the
-- limit hold in parallel, and account erasure already deletes the row. No browser role may read it.
alter table public.notification_preferences
  add column push_test_sent_at timestamptz[] not null default '{}';

-- One test push for one device of one user: at most one per minute and ten per day. Only the server
-- calls it, with the verified user id and the VAPID key ids it can sign with; endpoint keys never
-- reach a browser role.
create function public.reserve_test_push(p_user_id uuid, p_endpoint text, p_vapid_key_ids text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_preferences public.notification_preferences; v_sub public.push_subscriptions; v_sent timestamptz[];
begin
  select * into v_preferences from public.notification_preferences p where p.user_id = p_user_id for update;
  if not found or not v_preferences.push_enabled or privacy_internal.producer_paused(p_user_id) then
    return jsonb_build_object('status', 'unavailable');
  end if;
  -- A foreign endpoint and an unknown one look the same.
  select * into v_sub from public.push_subscriptions s where s.endpoint = p_endpoint and s.user_id = p_user_id;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if v_sub.retired_at is not null or (v_sub.expires_at is not null and v_sub.expires_at <= now()) then
    return jsonb_build_object('status', 'expired');
  end if;
  -- A device the server cannot sign for gets nothing, so it does not use up the limit.
  if not coalesce(v_sub.vapid_key_id = any(p_vapid_key_ids), false) then
    return jsonb_build_object('status', 'unavailable');
  end if;
  v_sent := array(select t from unnest(v_preferences.push_test_sent_at) t where t > now() - interval '24 hours' order by t);
  if cardinality(v_sent) >= 10 or exists (select 1 from unnest(v_sent) t where t > now() - interval '60 seconds') then
    return jsonb_build_object('status', 'too_many');
  end if;
  update public.notification_preferences set push_test_sent_at = array_append(v_sent, now()) where user_id = p_user_id;
  return jsonb_build_object('status', 'ready', 'subscription', jsonb_build_object(
    'endpoint', v_sub.endpoint, 'p256dh', v_sub.p256dh, 'auth', v_sub.auth,
    'locale', v_sub.locale, 'vapid_key_id', v_sub.vapid_key_id));
end;
$function$;
revoke execute on function public.reserve_test_push(uuid, text, text[]) from public, anon, authenticated;
grant execute on function public.reserve_test_push(uuid, text, text[]) to service_role;

-- Same as the previous definition, and also returns the notice kind and its subject.
create or replace function public.prepare_notification_push(p_notification_id uuid, p_subscription_id uuid, p_claim_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_job public.notification_push_jobs; v_sub public.push_subscriptions; v_n public.notifications; v_d public.notification_push_deliveries; v_allowed boolean; v_subject uuid;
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
  return jsonb_build_object('subscription', to_jsonb(v_sub), 'category', v_n.category, 'kind', v_n.kind,
    'subject', v_subject, 'attempt', v_d.attempt_count + 1);
end;
$function$;
