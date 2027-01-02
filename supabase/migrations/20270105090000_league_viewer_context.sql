begin;

-- PAF-332: the caller's finishing place, next League match and results waiting for a League. New readers
-- only: list_leagues, get_league_standings and close_league keep their answers, so the live app (strict
-- decoders, migrations run before the Worker) is unaffected.

-- Own place on the latest published version of each closed League of one community. No row: the caller
-- did not take part, or the League has no snapshot.
create function public.get_my_league_positions(p_community_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception using errcode = '28000', message = 'UNAUTHENTICATED';
  end if;
  perform public.assert_actor_not_provisional();
  if p_community_id is null or not public.is_community_member(p_community_id) then
    raise exception using errcode = '42501', message = 'LEAGUE_FORBIDDEN';
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'league_id', p.league_id, 'position', p.league_position) order by p.league_id)
      from public.statistics_league_positions p
      join public.leagues l on l.id = p.league_id
     where p.player_id = v_uid and p.community_id = p_community_id and l.status = 'closed'
       -- The League's latest version, not the caller's: a correction can leave the caller out.
       and p.standings_version = (select pg_catalog.max(s.standings_version)
             from public.league_standings_snapshots s where s.league_id = l.id)
  ), '[]'::jsonb);
end $$;

-- The caller's situation in one League, readable by whoever can read the League (get_league).
create function public.get_league_viewer_context(p_league_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_league public.leagues;
  v_member boolean;
  v_next jsonb;
  v_awaiting bigint;
begin
  if v_uid is null or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception using errcode = '28000', message = 'UNAUTHENTICATED';
  end if;
  perform public.assert_actor_not_provisional();
  select * into v_league from public.leagues l where l.id = p_league_id;
  v_member := found and public.is_community_member(v_league.community_id);
  -- Unknown and unreadable Leagues fail identically.
  if not v_member and not public.league_actor_has_participation(v_league.id) then
    raise exception using errcode = 'P0002', message = 'LEAGUE_NOT_FOUND';
  end if;

  -- A former participant has no next match.
  if v_member then
    -- The first future open match of the League where the caller is in a quartet, complete or still
    -- filling. A player queued beyond the last playable quartet (a reserve) has no match.
    with mine as materialized (
      select e.id, e.starts_at, e.timezone, e.venue_name, q.roster_position
        from public.match_events e
        join public.match_event_registrations r
          on r.match_event_id = e.id and r.user_id = v_uid and r.lifecycle = 'accepted'
        cross join lateral public.match_registration_roster(e.id) q
       where e.league_id = v_league.id and e.status = 'open' and e.starts_at > pg_catalog.now()
         and q.user_id = v_uid
         and (q.participation_status = 'playing' or (q.participation_status = 'reserve'
           and (e.maximum_registrations is null or q.playing_total < e.maximum_registrations / 4 * 4)))
         and public.can_read_match_event(e.id)
       order by e.starts_at, e.id
       limit 1
    ), pairs as (
      select p.registration_id, p.team
        from mine cross join lateral public.match_event_valid_planned_pairs(mine.id) p
    ), seats as (
      select q.user_id, p.team
        from mine
        cross join lateral public.match_registration_roster(mine.id) q
        left join pairs p on p.registration_id = q.registration_id
       where (q.roster_position - 1) / 4 = (mine.roster_position - 1) / 4
    )
    select pg_catalog.jsonb_build_object(
        'event_id', mine.id,
        'starts_at', public.league_utc_text(mine.starts_at),
        'timezone', mine.timezone,
        'venue_name', mine.venue_name,
        'own_team', (select s.team from seats s where s.user_id = v_uid),
        'players', coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
              -- The same scoped id as the standings, so the two can be matched.
              'player_id', privacy_internal.participant_ref(s.user_id, v_league.id),
              'display_name', profile.display_name,
              'team', s.team) order by s.team, s.user_id)
            from seats s
            left join public.player_profiles profile on profile.user_id = s.user_id
           where s.user_id <> v_uid), '[]'::jsonb))
      into v_next
      from mine;
  end if;

  if public.league_actor_can_manage(v_league.community_id, v_league.owner_id) and v_member then
    select pg_catalog.count(*) into v_awaiting
      from public.match_events e
      join public.match_event_result_proposals p on p.match_event_id = e.id
     where e.league_id = v_league.id and e.status <> 'cancelled' and p.status in ('pending', 'disputed');
  end if;

  return pg_catalog.jsonb_build_object(
    'league_id', v_league.id,
    'next_match', v_next,
    'awaiting_results', v_awaiting,
    'own_positions', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'standings_version', p.standings_version, 'position', p.league_position)
          order by p.standings_version desc)
        from public.statistics_league_positions p
       where p.league_id = v_league.id and p.player_id = v_uid), '[]'::jsonb));
end $$;

revoke all on function public.get_my_league_positions(uuid), public.get_league_viewer_context(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_league_positions(uuid), public.get_league_viewer_context(uuid)
  to authenticated;

commit;
