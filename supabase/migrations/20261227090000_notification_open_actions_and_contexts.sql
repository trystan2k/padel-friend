-- PAF-279: notification data for the "Needs you" inbox, result scoreboard and level change.
-- Replaced functions start from their live definitions (pg_get_functiondef).

-- "Needs you": only the notices the caller can still act on. A separate read from the paginated
-- feed, so an old unanswered notice is never missed. One row per subject, newest notice wins.
create index notifications_recipient_attention_idx
  on public.notifications (recipient_user_id, sequence desc)
  where kind in ('result_review_needed', 'result_deadline_reminder', 'match_registration_requested',
    'match_reconfirmation_required', 'match_event_invitation', 'community_invitation',
    'result_entry_ready', 'result_amendment_requested', 'level_review_requested', 'result_disputed');

create function public.get_my_notification_attention(
  p_category text default null,
  p_limit integer default 20
)
returns table (
  id uuid, kind text, category text, target_type text, target_id uuid, community_id uuid,
  sequence bigint, created_at timestamptz, read_at timestamptz, deadline_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_platform_admin boolean;
begin
  if v_uid is null or coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform public.assert_actor_not_provisional();
  if p_category is not null and p_category not in ('matches', 'results', 'community', 'rankings') then
    raise exception 'Invalid category' using errcode = '22023';
  end if;
  if p_limit is null or p_limit not between 1 and 20 then
    raise exception 'Invalid limit' using errcode = '22023';
  end if;
  v_platform_admin := public.is_platform_admin();

  return query
  with mine as (
    select n.id, n.event_key, n.kind, n.category, n.target_type, n.target_id, n.community_id,
        n as notice
      from public.notifications n
     where n.recipient_user_id = v_uid
       and n.kind in ('result_review_needed', 'result_deadline_reminder', 'match_registration_requested',
    'match_reconfirmation_required', 'match_event_invitation', 'community_invitation',
    'result_entry_ready', 'result_amendment_requested', 'level_review_requested', 'result_disputed')
       and (p_category is null or n.category = p_category)
  ), admin_communities as (
    select c.community_id
      from (select distinct m.community_id from mine m where m.community_id is not null) c
     where public.is_community_admin(c.community_id)
  ), -- Each branch carries its notice row. Joining back to mine by id would be quadratic: the planner
  -- cannot estimate this CTE (stale statistics, cached generic plan) and re-runs every branch.
  actionable (notice, subject, deadline_at) as (
    select m.notice, 'result_review:' || p.id::text, v.review_deadline_at
      from mine m
      join public.notification_result_links l on l.notification_id = m.id
      join public.match_event_result_proposals p on p.id = l.proposal_id
        and p.status = 'pending' and p.active_version = l.proposal_version
      join public.match_event_result_proposal_versions v
        on v.proposal_id = p.id and v.version = p.active_version
      join public.match_events e on e.id = p.match_event_id and e.id = l.match_event_id
        and e.id = m.target_id and e.community_id is not distinct from m.community_id
     where m.kind in ('result_review_needed', 'result_deadline_reminder')
       and m.category = 'results' and m.target_type = 'result_available'
       and v.review_deadline_at > v_now and v.submitted_by <> v_uid
       and (v.teams -> 'team_a' ? v_uid::text or v.teams -> 'team_b' ? v_uid::text)
       and not exists (select 1 from public.match_event_result_reviews w
         where w.proposal_id = p.id and w.proposal_version = v.version
           and w.reviewer_user_id = v_uid and w.decision = 'approve')
       and (e.created_by = v_uid
      or e.community_id in (select a.community_id from admin_communities a)
      or exists (select 1 from public.match_event_registrations r
        where r.match_event_id = e.id and r.user_id = v_uid
          and r.lifecycle = 'accepted' and r.cancelled_at is null))
    union all
    select m.notice, 'registration:' || t.id::text, e.registration_cutoff_at
      from mine m
      join public.match_events e on e.id = m.target_id and e.community_id is not distinct from m.community_id
      join public.match_event_registration_attempts t on t.id = (
          case when m.event_key ~ '^match\.registration_requested:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            then pg_catalog.split_part(m.event_key, ':', 3)::uuid end)
        and t.match_event_id = e.id
      join public.match_event_registrations r
        on r.id = t.registration_id and r.current_attempt_id = t.id
      join public.match_event_registration_state s on s.match_event_id = e.id
     where m.kind = 'match_registration_requested'
       and m.category = 'matches' and m.target_type = 'match_event'
       and t.outcome = 'pending' and t.ended_at is null and r.lifecycle = 'pending'
       and e.created_by = v_uid and t.user_id <> v_uid
       and e.status <> 'cancelled' and s.results_protected_at is null
      and s.cutoff_processed_at is null and e.starts_at > v_now and e.registration_cutoff_at > v_now
    union all
    select m.notice, 'reconfirmation:' || e.id::text, e.registration_cutoff_at
      from mine m
      join public.match_events e on e.id = m.target_id and e.community_id is not distinct from m.community_id
      join public.match_event_registrations r on r.match_event_id = e.id and r.user_id = v_uid
      join public.match_event_registration_state s on s.match_event_id = e.id
     where m.kind = 'match_reconfirmation_required'
       and m.category = 'matches' and m.target_type = 'match_event'
       and r.lifecycle = 'accepted' and r.cancelled_at is null
       and r.confirmed_generation < r.required_generation
       and r.required_generation = e.reconfirmation_generation
       and e.status <> 'cancelled' and s.results_protected_at is null
      and s.cutoff_processed_at is null and e.starts_at > v_now and e.registration_cutoff_at > v_now
    union all
    select m.notice, 'match_invitation:' || i.id::text, e.registration_cutoff_at
      from mine m
      join public.match_events e on e.id = m.target_id and e.community_id is not distinct from m.community_id
      join public.match_event_invites i on i.id = (
          case when m.event_key ~ '^match\.invitation:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            then pg_catalog.split_part(m.event_key, ':', 2)::uuid end)
        and i.match_event_id = e.id and i.invitee_user_id = v_uid and i.status = 'pending'
      join public.match_event_registration_state s on s.match_event_id = e.id
     where m.kind = 'match_event_invitation'
       and m.category = 'matches' and m.target_type = 'match_event'
       and e.status <> 'cancelled' and s.results_protected_at is null
      and s.cutoff_processed_at is null and e.starts_at > v_now and e.registration_cutoff_at > v_now
       and public.can_read_match_event(e.id)
    union all
    select m.notice, 'community_invitation:' || i.id::text, i.expires_at
      from mine m
      join public.community_invitations i on i.id = m.target_id
        and i.community_id = m.community_id and i.invitee_user_id = v_uid
      join public.communities c on c.id = i.community_id and c.visibility = 'private'
     where m.kind = 'community_invitation'
       and m.category = 'community' and m.target_type = 'community_invitation'
       and i.redeemed_at is null and i.revoked_at is null and i.expires_at > v_now
       -- accept_community_invitation refuses an open or inactive membership.
       and not exists (select 1 from public.community_members cm
         where cm.community_id = i.community_id and cm.user_id = v_uid
           and (cm.valid_until is null or cm.status = 'inactive'))
    union all
    select m.notice, 'result_entry:' || e.id::text, null::timestamptz
      from mine m
      join public.match_event_result_entry_ready_dispatch d
        on d.notification_id = m.id and d.creator_user_id = v_uid
      join public.match_events e on e.id = d.match_event_id
        and e.id = m.target_id and e.community_id is not distinct from m.community_id
     where m.kind = 'result_entry_ready'
       and m.category = 'results' and m.target_type = 'match_event'
       and e.status <> 'cancelled'
       and (e.created_by = v_uid or e.community_id in (select a.community_id from admin_communities a))
       -- At least one full playing group, grouped as result submission groups it, has no result.
       and exists (
         select 1 from (
           select (pg_catalog.row_number() over (order by r.accepted_order, r.id) - 1) / 4 + 1
               as group_number
             from public.match_event_registrations r
            where r.match_event_id = e.id and r.lifecycle = 'accepted'
              and r.cancelled_at is null and r.participation_status = 'playing'
         ) q
         group by q.group_number
         having pg_catalog.count(*) = 4
           and not exists (select 1 from public.match_event_result_proposals p
             where p.match_event_id = e.id and p.group_number = q.group_number))
    union all
    select m.notice, 'result_amendment:' || q.id::text, null::timestamptz
      from mine m
      join public.result_amendment_requests q on q.id = (
          case when m.event_key ~ '^result\.amendment_requested:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            then pg_catalog.split_part(m.event_key, ':', 2)::uuid end)
      join public.match_events e on e.id = q.match_event_id
        and e.id = m.target_id and e.community_id is not distinct from m.community_id
     where m.kind = 'result_amendment_requested'
       and m.category = 'results' and m.target_type = 'result_available'
       and q.lifecycle = 'requested' and q.requester_id <> v_uid
       and (e.created_by = v_uid or e.community_id in (select a.community_id from admin_communities a))
    union all
    select m.notice, 'level_review:' || q.id::text, null::timestamptz
      from mine m
      join public.player_level_review_requests q on q.id = m.target_id
     where v_platform_admin and m.kind = 'level_review_requested'
       and m.category = 'rankings' and m.target_type = 'level_review_request'
       and m.community_id is null and q.status in ('pending', 'under_review')
    union all
    select m.notice, 'result_dispute:' || p.id::text, null::timestamptz
      from mine m
      join public.notification_result_links l on l.notification_id = m.id
      join public.match_event_result_proposals p on p.id = l.proposal_id
      join public.match_events e on e.id = p.match_event_id and e.id = l.match_event_id
        and e.id = m.target_id and e.community_id is not distinct from m.community_id
     where m.kind = 'result_disputed'
       and m.category = 'results' and m.target_type = 'result_available'
       and e.community_id in (select a.community_id from admin_communities a)
       and ((p.status = 'disputed' and p.active_version = l.proposal_version)
         or exists (select 1 from public.result_amendment_requests q
           where q.proposal_id = p.id and q.lifecycle = 'disputed'
             and q.candidate_version = l.proposal_version))
       and not exists (select 1 from public.result_dispute_resolutions x
         where x.proposal_id = p.id and x.candidate_version = l.proposal_version)
  ), newest as (
    select distinct on (a.subject) (a.notice).id, (a.notice).kind, (a.notice).category,
        (a.notice).target_type, (a.notice).target_id, (a.notice).community_id,
        (a.notice).sequence, (a.notice).created_at, (a.notice).read_at, a.deadline_at
      from actionable a
     order by a.subject, (a.notice).sequence desc
  )
  select w.id, w.kind, w.category, w.target_type, w.target_id, w.community_id, w.sequence,
      w.created_at, w.read_at, w.deadline_at, pg_catalog.count(*) over ()
    from newest w
   order by w.deadline_at asc nulls last, w.sequence desc
   limit p_limit;
end $function$;

revoke all on function public.get_my_notification_attention(text, integer) from public, anon;
grant execute on function public.get_my_notification_attention(text, integer) to authenticated, service_role;

drop function public.get_my_match_notification_contexts(uuid[]);
CREATE FUNCTION public.get_my_match_notification_contexts(p_notification_ids uuid[])
 RETURNS TABLE(notification_id uuid, match_event_id uuid, event_status text, creator_display_name text, scheduled_at timestamp with time zone, timezone text, venue text, event_type match_event_type, playing_count integer, reserve_count integer, reserve_not_playing_count integer, accepted_count integer, reconfirmation_required_count integer, price_minor bigint, currency text, requester_display_name text, caller_participation match_registration_participation, caller_accepted_order bigint, caller_roster_position integer, registration_attempt_id uuid, registration_status text, can_decide boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin perform public.assert_actor_not_provisional();
  if auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then raise exception 'Authentication required' using errcode='28000'; end if;
  if coalesce(cardinality(p_notification_ids),0)>50 then raise exception 'Page too large' using errcode='22023'; end if;
  return query select n.id,e.id,e.status,p.display_name,e.starts_at,e.timezone,e.venue_name,e.event_type,
    c.playing_count,c.reserve_count,c.reserve_not_playing_count,c.accepted_count,c.reconfirmation_required_count,e.price_minor,e.currency,
    rq.display_name,cr.participation_status,cr.accepted_order,cr.roster_position,
    d.attempt_id,d.status,case when d.attempt_id is not null then d.status='pending' and ra.user_id<>auth.uid() end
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

drop function public.get_my_result_notification_contexts(uuid[]);
CREATE FUNCTION public.get_my_result_notification_contexts(p_notification_ids uuid[])
 RETURNS TABLE(notification_id uuid, notification_kind text, match_event_id uuid, community_id uuid, proposal_id uuid, proposal_version bigint, group_number bigint, proposal_status text, current_version bigint, current_status text, is_current boolean, classification text, winner_sets integer, loser_sets integer, score text, submitted_by_name text, review_deadline_at timestamp with time zone, venue text, starts_at timestamp with time zone, timezone text, entry_ready boolean, sets jsonb, team_a jsonb, team_b jsonb, caller_side text, level_before numeric, level_after numeric, rating_pending boolean, auto_confirmed boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor_id uuid := auth.uid();
begin perform public.assert_actor_not_provisional();
  if v_actor_id is null or coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if coalesce(cardinality(p_notification_ids), 0) > 50 then
    raise exception 'Page too large' using errcode = '22023';
  end if;

  return query
  select n.id, n.kind, e.id, e.community_id, p.id, link.proposal_version,
         p.group_number,
         case when p.active_version = link.proposal_version then p.status else 'superseded' end,
         p.active_version, p.status, p.active_version = link.proposal_version,
         version.classification,
         case
           when version.classification = 'team_a' then set_totals.team_a_sets
           when version.classification = 'team_b' then set_totals.team_b_sets
           else null::integer
         end,
         case
           when version.classification = 'team_a' then set_totals.team_b_sets
           when version.classification = 'team_b' then set_totals.team_a_sets
           else null::integer
         end,
         (select pg_catalog.string_agg(
            (set_row.value ->> 'team_a_games') || '–' || (set_row.value ->> 'team_b_games'),
            ', ' order by set_row.ordinality
          ) from pg_catalog.jsonb_array_elements(version.sets)
              with ordinality as set_row(value, ordinality)),
         submitter.display_name, version.review_deadline_at,
         e.venue_name, e.starts_at, e.timezone, false,
         version.sets,
         (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'display_name', profile.display_name,
             'is_self', player.value = v_actor_id::text) order by player.ordinality)
           from pg_catalog.jsonb_array_elements_text(version.teams -> 'team_a')
             with ordinality as player(value, ordinality)
           left join public.player_profiles profile on profile.user_id = player.value::uuid),
         (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'display_name', profile.display_name,
             'is_self', player.value = v_actor_id::text) order by player.ordinality)
           from pg_catalog.jsonb_array_elements_text(version.teams -> 'team_b')
             with ordinality as player(value, ordinality)
           left join public.player_profiles profile on profile.user_id = player.value::uuid),
         caller.side, level.before_level, level.after_level,
         coalesce(n.kind = 'result_confirmed' and e.event_type = 'competitive'
           and version.classification <> 'incomplete' and caller.side is not null
           and official.ratable_eligible and level.after_level is null
           and exists (select 1 from public.global_player_ratings g where g.user_id = v_actor_id), false),
         coalesce(official.source = 'AUTO_48H', false)
    from public.notifications n
    join public.notification_result_links link on link.notification_id = n.id
    join public.match_event_result_proposals p on p.id = link.proposal_id
    join public.match_events e on e.id = p.match_event_id
      and e.id = link.match_event_id
      and e.id = n.target_id
      and e.community_id is not distinct from n.community_id
    join public.match_event_result_proposal_versions version
      on version.proposal_id = link.proposal_id
     and version.version = link.proposal_version
    left join public.player_profiles submitter on submitter.user_id = version.submitted_by
    -- Stored classification and these counts share the immutable sets facts;
    -- count completed set wins using classify_match_result_sets' predicate.
    left join lateral (
      select
        (count(*) filter (where (set_row.value ->> 'completed')::boolean
          and (set_row.value ->> 'team_a_games')::integer
            > (set_row.value ->> 'team_b_games')::integer))::integer as team_a_sets,
        (count(*) filter (where (set_row.value ->> 'completed')::boolean
          and (set_row.value ->> 'team_b_games')::integer
            > (set_row.value ->> 'team_a_games')::integer))::integer as team_b_sets
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(version.sets) = 'array'
          then version.sets else '[]'::jsonb end
      ) as set_row(value)
    ) set_totals on true
    cross join lateral (
      select case when version.teams -> 'team_a' ? v_actor_id::text then 'team_a'
        when version.teams -> 'team_b' ? v_actor_id::text then 'team_b' end as side
    ) caller
    -- Present only while the official result is the linked version.
    left join lateral (
      select c.ratable_eligible, c.source
        from public.match_event_result_official_state o
        join public.match_event_result_confirmations c on c.id = o.current_confirmation_id
       where o.proposal_id = p.id and not o.is_void and o.current_version = link.proposal_version
         and (link.confirmation_id is null or o.current_confirmation_id = link.confirmation_id)
    ) official on true
    -- The caller's own level change, only when both the statistics fact and the rating
    -- calculation belong to the linked version. Rounded as rating history shows it.
    left join lateral (
      select pg_catalog.round(f.before_level, 2) as before_level,
          pg_catalog.round(f.after_level, 2) as after_level
        from public.statistics_participant_facts f
        join public.statistics_group_facts g
          on g.game_group_id = f.game_group_id and g.proposal_version = link.proposal_version
        join public.player_rating_events re
          on re.game_group_id = f.game_group_id and re.user_id = f.user_id
        cross join lateral (
          select k.is_active, k.proposal_version
            from public.player_rating_event_sources k
           where k.rating_event_id = re.id and k.projection_revision <= public.rating_committed_revision()
           order by k.projection_revision desc limit 1
        ) source
       where n.kind = 'result_confirmed' and official.ratable_eligible is not null
         and f.game_group_id = p.id and f.user_id = v_actor_id and f.rating_calc_revision is not null
         and source.is_active and source.proposal_version = link.proposal_version
    ) level on true
   where n.id = any(coalesce(p_notification_ids, '{}'::uuid[]))
     and n.recipient_user_id = v_actor_id
     and n.category = 'results'
     and n.target_type = 'result_available'
     and n.kind in ('result_review_needed', 'result_added', 'result_corrected',
       'result_disputed', 'result_confirmed', 'result_deadline_reminder',
       'result_amendment_resolved', 'result_amendment_requested', 'result_amendment_accepted', 'result_amendment_rejected', 'result_repair_queued', 'result_repair_applied', 'result_repair_failed')
     and (
       e.created_by = v_actor_id
       or public.is_community_admin(e.community_id)
       or exists (
         select 1 from public.match_event_registrations r
          where r.match_event_id = e.id
            and r.user_id = v_actor_id
            and r.lifecycle = 'accepted'
            and r.cancelled_at is null
       )
     )
  union all
  select n.id, n.kind, e.id, e.community_id, null::uuid, null::bigint,
         null::bigint, null::text, null::bigint, null::text, true,
         null::text, null::integer, null::integer, null::text, null::text,
         null::timestamptz, e.venue_name, e.starts_at, e.timezone, true,
         null::jsonb, null::jsonb, null::jsonb, null::text, null::numeric, null::numeric, false, false
    from public.notifications n
    join public.match_event_result_entry_ready_dispatch dispatch
      on dispatch.notification_id = n.id
     and dispatch.creator_user_id = n.recipient_user_id
    join public.match_events e on e.id = dispatch.match_event_id
      and e.id = n.target_id
      and e.community_id is not distinct from n.community_id
   where n.id = any(coalesce(p_notification_ids, '{}'::uuid[]))
     and n.recipient_user_id = v_actor_id
     and n.category = 'results'
     and n.target_type = 'match_event'
     and n.kind = 'result_entry_ready'
     and (
       e.created_by = v_actor_id
       or public.is_community_admin(e.community_id)
       or exists (
         select 1 from public.match_event_registrations r
          where r.match_event_id = e.id
            and r.user_id = v_actor_id
            and r.lifecycle = 'accepted'
            and r.cancelled_at is null
       )
     );
end $function$;

revoke all on function public.get_my_result_notification_contexts(uuid[]) from public, anon;
grant execute on function public.get_my_result_notification_contexts(uuid[]) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_my_notification_target_v3(p_notification_id uuid)
 RETURNS TABLE(target_status text, community_id uuid, community_name text, invitation_id uuid, membership_status text, match_event_id uuid, match_available boolean, kind text, created_at timestamp with time zone, result_context jsonb, level_review_context jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor_id uuid := auth.uid();
  v_notification public.notifications%rowtype;
  v_legacy record;
  v_result record;
  v_request public.player_level_review_requests%rowtype;
begin
  if v_actor_id is null or coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  -- Provisional actors stay locked out of this entry point, as the definition it replaces was.
  perform public.assert_actor_not_provisional();
  select n.* into v_notification from public.notifications n
   where n.id = p_notification_id and n.recipient_user_id = v_actor_id;
  if not found then raise exception 'Notification unavailable' using errcode = '42501'; end if;

  if v_notification.target_type = 'level_review_request' then
    select r.* into v_request from public.player_level_review_requests r
     where r.id = v_notification.target_id and r.owner_id = v_actor_id
       and v_notification.category = 'rankings'
       and v_notification.community_id is null
       and ((v_notification.kind = 'level_review_approved' and r.status = 'approved')
         or (v_notification.kind = 'level_review_rejected' and r.status = 'rejected'));
    if not found then
      return query select 'unavailable', null::uuid, null::text, null::uuid, null::text,
        null::uuid, false, v_notification.kind, v_notification.created_at, null::jsonb, null::jsonb;
      return;
    end if;
    return query select 'level_review_available', null::uuid, null::text, null::uuid, null::text,
      null::uuid, false, v_notification.kind, v_notification.created_at, null::jsonb,
      pg_catalog.jsonb_build_object(
        'request_id', v_request.id, 'outcome', v_request.status,
        'requested_min_level', v_request.requested_min_level,
        'requested_max_level', v_request.requested_max_level,
        'approved_level', v_request.approved_level,
        'decided_at', public.rating_utc_text(v_request.decided_at),
        'decision_note', v_request.decision_note,
        'adjustment_id', v_request.adjustment_id,
        'previous_level', (select a.before_display_level from public.player_rating_admin_adjustments a
          where a.id = v_request.adjustment_id));
    return;
  end if;

  select result_context.* into v_result
    from public.get_my_result_notification_contexts(array[p_notification_id]) result_context
   limit 1;
  if found then
    return query select 'result_available', null::uuid, null::text, null::uuid, null::text,
      v_result.match_event_id, true, v_notification.kind, v_notification.created_at,
      pg_catalog.to_jsonb(v_result), null::jsonb;
    return;
  end if;

  select target.* into v_legacy
    from public.get_my_notification_target_v2(p_notification_id) target;
  return query select v_legacy.target_status, v_legacy.community_id, v_legacy.community_name,
    v_legacy.invitation_id, v_legacy.membership_status, v_legacy.match_event_id,
    v_legacy.match_available, v_notification.kind, v_notification.created_at, null::jsonb,
    null::jsonb;
end $function$;

revoke all on function public.get_my_notification_target_v3(uuid) from public, anon;
grant execute on function public.get_my_notification_target_v3(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
