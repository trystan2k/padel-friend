-- A separate push switch for place requests (PAF-282).
-- Existing rows copy push_matches, so nobody who turned match updates off starts to get requests.
alter table public.notification_preferences
  add column push_requests boolean not null default true;
update public.notification_preferences set push_requests = push_matches;

grant select (push_requests) on public.notification_preferences to authenticated;

-- One signature only: named RPC calls would be ambiguous with two. The seventh input is optional so
-- a Worker that still sends six keeps working and never changes the stored request choice.
drop function public.set_my_notification_preferences(boolean, boolean, boolean, boolean, boolean, boolean);

create function public.set_my_notification_preferences(
  p_push_enabled boolean,
  p_push_community boolean,
  p_push_matches boolean,
  p_push_results boolean,
  p_push_rankings boolean,
  p_push_leagues boolean,
  p_push_requests boolean default null
) returns public.notification_preferences
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_preferences public.notification_preferences;
begin perform public.assert_actor_not_provisional();
  if p_push_enabled is null or p_push_community is null or p_push_matches is null
    or p_push_results is null or p_push_rankings is null or p_push_leagues is null then
    raise exception using errcode = '22004', message = 'Notification preferences cannot be null';
  end if;
  if (select auth.uid()) is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception using errcode = '28000', message = 'Authentication required';
  end if;

  insert into public.notification_preferences (
    user_id, push_enabled, push_community, push_matches, push_results, push_rankings, push_leagues,
    push_requests, critical_in_app_enabled
  ) values (
    (select auth.uid()), p_push_enabled, p_push_community, p_push_matches, p_push_results,
    p_push_rankings, p_push_leagues, coalesce(p_push_requests, p_push_matches), true
  )
  on conflict (user_id) do update set
    push_enabled = excluded.push_enabled,
    push_community = excluded.push_community,
    push_matches = excluded.push_matches,
    push_results = excluded.push_results,
    push_rankings = excluded.push_rankings,
    push_leagues = excluded.push_leagues,
    push_requests = coalesce(p_push_requests, public.notification_preferences.push_requests),
    critical_in_app_enabled = true,
    updated_at = now()
  returning * into v_preferences;

  return v_preferences;
end;
$function$;
revoke execute on function public.set_my_notification_preferences(boolean, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.set_my_notification_preferences(boolean, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

-- Same as the previous definition except that place requests have their own switch.
create or replace function public.prepare_notification_push(p_notification_id uuid, p_subscription_id uuid, p_claim_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_job public.notification_push_jobs; v_sub public.push_subscriptions; v_n public.notifications; v_d public.notification_push_deliveries; v_allowed boolean;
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
  return jsonb_build_object('subscription', to_jsonb(v_sub), 'category', v_n.category, 'attempt', v_d.attempt_count + 1);
end;
$function$;
