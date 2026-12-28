-- PAF-286: match list filters, caller details, the invitation rule and `organized_past`.
--
-- The function was patched by text in several earlier migrations; this is the complete body, taken
-- from the live definition. Change it here-on by writing the full body again.
--
-- The signature changes, so the old function is dropped and the new one created in one transaction:
-- two versions side by side would make the API call ambiguous. New arguments have defaults and come
-- last, so calls without them keep working (production migrates before the Worker is deployed).
--
-- Invitation rule: an open match is the caller's because of an invitation only while the invitation
-- is pending and the registration cutoff is ahead, or while it is accepted and the join request still
-- waits for the organizer. A cancelled match stays visible to every invited player. An invitation
-- alone never puts a match in `past`.

drop function public.list_match_events(text, uuid, text, integer, timestamptz);

create function public.list_match_events(
  p_entry text,
  p_community_id uuid default null,
  p_cursor text default '',
  p_limit integer default 20,
  p_as_of timestamptz default now(),
  p_my_level boolean default false,
  p_today boolean default false,
  p_event_type public.match_event_type default null
)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  -- A filter on another entry is an error, never ignored in silence.
  if p_entry is distinct from 'available'
    and (coalesce(p_my_level, false) or coalesce(p_today, false) or p_event_type is not null) then
    raise exception 'MATCH_LIST_FILTER_INVALID' using errcode = '22023';
  end if;

  return query
  with snapshot as materialized (
    select coalesce(p_as_of, now()) as as_of
  ), parsed as (
    select split_part(p_cursor, '|', 1) as instant, split_part(p_cursor, '|', 2) as id
  ), cursor_values as (
    select
      case when p_cursor like '%|%' and parsed.id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and pg_catalog.pg_input_is_valid(parsed.instant, 'timestamptz') then parsed.instant::timestamptz end as starts_at,
      case when p_cursor like '%|%' and parsed.id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and pg_catalog.pg_input_is_valid(parsed.instant, 'timestamptz') then parsed.id::uuid end as event_id
    from parsed
  ), candidates as materialized (
    -- Restrict, filter and order BEFORE the roster, count and caller readers run.
    select e.*
    from public.match_events e
    cross join snapshot s
    cross join cursor_values v
    where (p_community_id is null or e.community_id = p_community_id)
      and public.can_read_match_event(e.id)
      and case p_entry
        when 'available' then
          (not coalesce(p_my_level, false) or not e.restriction_enabled
            or exists (select 1 from public.global_player_ratings r
              where r.user_id = auth.uid() and r.display_level between e.min_level and e.max_level))
          -- "Today" is the event's own calendar day, in its own timezone.
          and (not coalesce(p_today, false)
            or (e.starts_at at time zone e.timezone)::date = (s.as_of at time zone e.timezone)::date)
          and (p_event_type is null or e.event_type = p_event_type)
        when 'my' then
          e.starts_at > s.as_of
          and (e.created_by = auth.uid()
            or exists (select 1 from public.match_event_registrations r
              where r.match_event_id = e.id and r.user_id = auth.uid()
                and (r.lifecycle = 'accepted' or e.status = 'cancelled'))
            or exists (select 1 from public.match_event_invites i
              where i.match_event_id = e.id and i.invitee_user_id = auth.uid()
                and (e.status = 'cancelled' or (e.registration_cutoff_at > s.as_of
                  and (i.status = 'pending' or (i.status = 'accepted' and exists (
                    select 1 from public.match_event_registrations r
                    where r.match_event_id = e.id and r.user_id = auth.uid() and r.lifecycle = 'pending')))))))
        when 'past' then
          e.starts_at <= s.as_of
          and (e.created_by = auth.uid()
            or exists (select 1 from public.match_event_registrations r
              where r.match_event_id = e.id and r.user_id = auth.uid()
                and (r.lifecycle = 'accepted' or e.status = 'cancelled')))
        when 'organized_past' then
          -- Matches the caller organized and has no place in the statistics history for.
          e.starts_at <= s.as_of
          and e.created_by = auth.uid()
          and not exists (select 1 from public.statistics_group_facts g
            join public.statistics_participant_facts f on f.game_group_id = g.game_group_id
            where g.match_event_id = e.id and f.user_id = auth.uid())
          and not exists (select 1 from public.statistics_participant_lifecycle l
            where l.event_id = e.id and l.user_id = auth.uid())
        else false
      end
      and (v.starts_at is null
        or (p_entry in ('past', 'organized_past') and (e.starts_at, e.id) < (v.starts_at, v.event_id))
        or (p_entry not in ('past', 'organized_past') and (e.starts_at, e.id) > (v.starts_at, v.event_id)))
    order by
      case when p_entry in ('past', 'organized_past') then null else e.starts_at end asc,
      case when p_entry in ('past', 'organized_past') then null else e.id end asc,
      case when p_entry in ('past', 'organized_past') then e.starts_at end desc,
      case when p_entry in ('past', 'organized_past') then e.id end desc
    -- `available` is cut after the capacity check below, which needs the counts.
    limit case when p_entry = 'available' then null else least(greatest(coalesce(p_limit, 20), 1), 50) end
  ), eligible as (
    select e.*,
      c.name as community_name,
      p.display_name as creator_name,
      g.display_level as creator_level,
      n.accepted_count, n.playing_count, n.reserve_count, n.reserve_not_playing_count,
      n.reconfirmation_required_count,
      s.as_of,
      case
        when mine.needs_reconfirmation then 'reconfirmation_required'
        when e.created_by = auth.uid() then 'creator'
        when seat.participation_status is not null then seat.participation_status::text
        when invite.id is not null and (e.status = 'cancelled'
          or (invite.status = 'pending' and e.registration_cutoff_at > s.as_of)) then 'invited'
      end as caller_badge,
      case
        when mine.needs_reconfirmation then 'reconfirmation_required'
        else seat.participation_status::text
      end as caller_participation,
      case when seat.participation_status = 'playing'
        then (seat.roster_position - 1) / 4 + 1 end as caller_group_number,
      case when seat.participation_status <> 'playing'
        then seat.roster_position - seat.playing_total end as caller_reserve_position,
      case when invite.id is not null then jsonb_build_object(
        'id', invite.id,
        'effective_status', case when invite.status = 'pending' and e.registration_cutoff_at <= s.as_of
          then 'expired' else invite.status::text end,
        'expires_at', e.registration_cutoff_at,
        'inviter_name', inviter.display_name) end as caller_invitation,
      caller.caller_is_invited,
      caller.caller_eligibility,
      -- An accepted invitation that still waits for the organizer must keep saying so.
      caller.caller_requires_approval or coalesce(invite.status = 'accepted' and mine.lifecycle = 'pending'
        and e.status = 'open' and e.registration_cutoff_at > s.as_of, false) as caller_requires_approval
    from candidates e
    join public.communities c on c.id = e.community_id
    left join public.player_profiles p on p.user_id = e.created_by
    left join public.global_player_ratings g on g.user_id = e.created_by
    cross join snapshot s
    cross join lateral public.match_registration_counts(e.id, s.as_of) n
    cross join lateral public.match_event_caller_context(e.id) caller
    left join lateral (
      select r.lifecycle,
        coalesce(r.lifecycle = 'accepted' and r.cancelled_at is null
          and r.confirmed_generation < r.required_generation, false) as needs_reconfirmation
      from public.match_event_registrations r
      where r.match_event_id = e.id and r.user_id = auth.uid()
    ) mine on true
    -- Same source as Match detail, so the group and reserve place agree with it.
    left join lateral (
      select q.participation_status, q.roster_position, q.playing_total
      from public.match_registration_roster(e.id, s.as_of) q
      where q.user_id = auth.uid()
    ) seat on true
    left join public.match_event_invites invite
      on invite.match_event_id = e.id and invite.invitee_user_id = auth.uid()
    left join public.player_profiles inviter on inviter.user_id = invite.invited_by
    where public.can_read_match_event(e.id)
      and (p_community_id is null or e.community_id = p_community_id)
      and (p_entry <> 'available' or (e.status = 'open' and e.visibility = 'community_open'
        and e.starts_at > s.as_of and e.registration_cutoff_at > s.as_of
        and (e.maximum_registrations is null or n.accepted_count < e.maximum_registrations)))
  )
  select jsonb_build_object(
      'event_id', e.id, 'status', e.status, 'reconfirmation_generation', e.reconfirmation_generation,
      'community_id', e.community_id, 'community_name', e.community_name,
      'creator_id', privacy_internal.participant_ref(e.created_by, e.id), 'creator_name', e.creator_name,
      'creator_level', e.creator_level, 'starts_at', e.starts_at, 'timezone', e.timezone,
      'event_type', e.event_type, 'visibility', e.visibility, 'team_assignment_mode', e.team_assignment_mode,
      'venue_name', e.venue_name, 'maps_url', e.maps_url, 'photo_path', e.photo_path,
      'court_notes', e.court_notes, 'duration_minutes', e.duration_minutes, 'notes', e.notes,
      'court_booked', e.court_booked, 'restriction_enabled', e.restriction_enabled,
      'min_level', e.min_level, 'max_level', e.max_level, 'price_minor', e.price_minor,
      'currency', e.currency, 'payment_note', e.payment_note,
      'maximum_registrations', e.maximum_registrations, 'registration_cutoff_at', e.registration_cutoff_at,
      'accepted_count', e.accepted_count, 'playing_count', e.playing_count,
      'reserve_count', e.reserve_count, 'reserve_not_playing_count', e.reserve_not_playing_count,
      'reconfirmation_required_count', e.reconfirmation_required_count)
    || jsonb_build_object(
      'group_count', e.playing_count / 4,
      'more_needed', 4 - ((e.playing_count + e.reserve_count + e.reserve_not_playing_count) % 4),
      'is_past', e.starts_at <= e.as_of,
      'registration_open', e.status = 'open' and e.starts_at > e.as_of and e.registration_cutoff_at > e.as_of
        and (e.maximum_registrations is null or e.accepted_count < e.maximum_registrations),
      'caller_badge', e.caller_badge,
      'caller_participation', e.caller_participation,
      'caller_group_number', e.caller_group_number,
      'caller_reserve_position', e.caller_reserve_position,
      'caller_invitation', e.caller_invitation,
      'caller_is_invited', e.caller_is_invited, 'caller_eligibility', e.caller_eligibility,
      'caller_requires_approval', e.caller_requires_approval,
      'result_summary', public.match_event_result_summary(e.id), 'as_of', e.as_of,
      'cursor', to_char(e.starts_at, 'YYYY-MM-DD"T"HH24:MI:SS.USOF') || '|' || e.id::text)
    || public.match_event_competition(e.id)
  from eligible e
  order by
    case when p_entry in ('past', 'organized_past') then null else e.starts_at end asc,
    case when p_entry in ('past', 'organized_past') then null else e.id end asc,
    case when p_entry in ('past', 'organized_past') then e.starts_at end desc,
    case when p_entry in ('past', 'organized_past') then e.id end desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end
$function$;

revoke all on function public.list_match_events(text, uuid, text, integer, timestamptz, boolean, boolean, public.match_event_type) from public, anon;
grant execute on function public.list_match_events(text, uuid, text, integer, timestamptz, boolean, boolean, public.match_event_type) to authenticated;
