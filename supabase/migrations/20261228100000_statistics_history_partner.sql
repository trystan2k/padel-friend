-- PAF-287: the partner in match history.
--
-- The body is the live definition; only `p_include_partner` and the `partner` key are new. The key
-- is returned only on request: the deployed history decoder accepts exact fields only, and
-- production migrates before the Worker is deployed. The signature changes, so the old function is
-- dropped and the new one created in one transaction.
--
-- `partner` is the other player on the subject's side of a confirmed group: null without one,
-- `{"display_name": null}` for a player without a profile name. No id is returned.

begin;

drop function public.list_statistics_history(uuid, uuid, text, date, date, integer, timestamptz, text, bigint, uuid);

CREATE FUNCTION public.list_statistics_history(p_community_id uuid DEFAULT NULL::uuid, p_league_id uuid DEFAULT NULL::uuid, p_type text DEFAULT 'all'::text, p_from date DEFAULT NULL::date, p_through date DEFAULT NULL::date, p_limit integer DEFAULT 20, p_cursor_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_cursor_key text DEFAULT NULL::text, p_revision bigint DEFAULT NULL::bigint, p_subject_player_id uuid DEFAULT NULL::uuid, p_include_partner boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_viewer uuid;
  v_subject uuid;
  v_revision bigint;
  v_from timestamptz;
  v_until timestamptz;
  v_count integer;
  v_limit integer;
  v_items jsonb;
  v_next jsonb;
begin
  perform public.assert_actor_not_provisional();
  v_viewer := public.statistics_read_actor();
  v_subject := coalesce(p_subject_player_id, v_viewer);
  if v_subject <> v_viewer and (p_community_id is null or not exists (
    select 1 from public.community_members a join public.community_members b on a.community_id = b.community_id
     where a.community_id = p_community_id and a.user_id = v_viewer and b.user_id = v_subject
       and a.status = 'active' and b.status = 'active'
       and a.valid_from <= now() and (a.valid_until is null or a.valid_until > now())
       and b.valid_from <= now() and (b.valid_until is null or b.valid_until > now()))) then
    raise exception using errcode = 'P0002', message = 'STATISTICS_NOT_FOUND';
  end if;
  if p_type not in ('all', 'competitive', 'friendly')
    or p_limit is null or p_limit < 1
    or (p_cursor_at is null) <> (p_cursor_key is null)
    or (p_from is not null and p_through is not null and p_through < p_from)
    or (p_league_id is not null and p_community_id is null) then
    raise exception using errcode = '22023', message = 'STATISTICS_INVALID_INPUT';
  end if;
  if p_league_id is not null and not exists (
    select 1 from public.leagues l where l.id = p_league_id and l.community_id = p_community_id) then
    raise exception using errcode = '22023', message = 'STATISTICS_INVALID_INPUT';
  end if;
  select k.revision into v_revision from public.statistics_projection_control k;
  if p_revision is not null and p_revision <> v_revision then
    raise exception using errcode = 'P0001', message = 'STATISTICS_REVISION_STALE';
  end if;
  perform public.statistics_assert_rating_aligned();
  v_limit := least(p_limit, 100);
  v_from := p_from::timestamp at time zone 'UTC';
  v_until := (p_through + 1)::timestamp at time zone 'UTC';

  with a as materialized (
    select 'g:' || g.game_group_id::text as key, g.game_group_id as stable_id,
        'group'::text as kind, g.match_event_id as event_id, g.group_number, g.game_group_id as gid,
        case when g.classification = 'incomplete' then 'incomplete' else 'played' end as status,
        g.match_type, g.community_id, g.league_id, g.played_at as sort_at, g.played_at, pf.side as viewer_side,
        g.classification, g.sets, g.sets_a, g.sets_b, g.games_a, g.games_b, pf.rating_delta
      from public.statistics_participant_facts pf
      join public.statistics_group_facts g on g.game_group_id = pf.game_group_id
     where pf.user_id = v_subject
       and (p_community_id is null or g.community_id = p_community_id)
       and (p_type = 'all' or g.match_type = p_type)
       and (p_league_id is null or (g.league_id = p_league_id and g.league_eligible))
       and (v_from is null or g.played_at >= v_from) and (v_until is null or g.played_at < v_until)
       and (p_cursor_at is null or (g.played_at, g.game_group_id) < (p_cursor_at, p_cursor_key::uuid))
     order by g.played_at desc, g.game_group_id desc
     limit v_limit
  ), lifecycle as materialized (
    select case when l.entry_kind = 'group' then 'g:' || l.stable_id::text
                else 'e:' || l.event_id::text || ':' || coalesce(l.group_number, 0)::text end as key,
      l.stable_id, l.entry_kind as kind, l.event_id, l.group_number,
      case when l.entry_kind = 'group' then l.stable_id end as gid,
      l.lifecycle_status as status, l.match_type, l.community_id, l.league_id,
      l.sort_at, l.played_at, l.viewer_side, null::text as classification, null::jsonb as sets,
      null::integer as sets_a, null::integer as sets_b, null::integer as games_a,
      null::integer as games_b, null::numeric as rating_delta
    from public.statistics_participant_lifecycle l
    where l.user_id = v_subject and p_league_id is null
      and (p_community_id is null or l.community_id = p_community_id)
      and (p_type = 'all' or l.match_type = p_type)
      and (v_from is null or l.sort_at >= v_from) and (v_until is null or l.sort_at < v_until)
      and (l.lifecycle_status not in ('awaiting_result', 'reserve_not_playing') or l.sort_at <= now())
      and (p_cursor_at is null or (l.sort_at, l.stable_id) < (p_cursor_at, p_cursor_key::uuid))
    order by l.sort_at desc, l.stable_id desc
    limit v_limit
  ), paged as (
    select x.*, pg_catalog.row_number() over (order by x.sort_at desc, x.stable_id desc) as rn
      from (select * from a union all select * from lifecycle) x
     order by x.sort_at desc, x.stable_id desc
     limit v_limit
  )
  select pg_catalog.count(*)::integer,
      coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'key', q.key, 'kind', q.kind, 'event_id', q.event_id, 'group_number', q.group_number,
        'game_group_id', q.gid, 'status', q.status, 'match_type', q.match_type,
        'community_id', q.community_id, 'community_name', co.name,
        'league_id', q.league_id, 'league_name', le.name, 'venue_name', ev.venue_name, 'timezone', ev.timezone,
        'sort_at', public.statistics_utc_text(q.sort_at),
        'played_at', case when q.played_at is null then null else public.statistics_utc_text(q.played_at) end,
        'viewer_side', q.viewer_side,
        'opponents', coalesce((select pg_catalog.jsonb_agg(pr.display_name order by u.ordinality)
          from public.statistics_group_facts gf
          cross join lateral pg_catalog.unnest(case when q.viewer_side = 'team_a' then gf.team_b_players else gf.team_a_players end) with ordinality as u(id, ordinality)
          left join public.player_profiles pr on pr.user_id = u.id
          where gf.game_group_id = q.gid and q.status in ('played', 'incomplete')), '[]'::jsonb),
        'outcome', case when q.classification in ('team_a', 'team_b')
                        then case when q.classification = q.viewer_side then 'win' else 'loss' end
                        when q.classification = 'draw' then 'draw' end,
        'classification', q.classification, 'sets', q.sets,
        'sets_a', q.sets_a, 'sets_b', q.sets_b, 'games_a', q.games_a, 'games_b', q.games_b,
        'rating_delta', q.rating_delta)
        || case when p_include_partner then pg_catalog.jsonb_build_object('partner',
          (select pg_catalog.jsonb_build_object('display_name', pr.display_name)
             from public.statistics_group_facts gf
             cross join lateral pg_catalog.unnest(case q.viewer_side when 'team_a' then gf.team_a_players
               when 'team_b' then gf.team_b_players end) as u(id)
             left join public.player_profiles pr on pr.user_id = u.id
            where gf.game_group_id = q.gid and q.status in ('played', 'incomplete') and u.id <> v_subject
            limit 1)) else '{}'::jsonb end
        order by q.rn) filter (where q.rn <= v_limit), '[]'::jsonb),
      (pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('at', public.statistics_utc_text(q.sort_at), 'key', q.stable_id::text)
        order by q.rn) filter (where q.rn = v_limit)) -> 0
    into v_count, v_items, v_next
    from paged q
    join public.match_events ev on ev.id = q.event_id
    join public.communities co on co.id = q.community_id
    left join public.leagues le on le.id = q.league_id;

  return pg_catalog.jsonb_build_object(
    'items', v_items,
    'next_cursor', case when v_count = v_limit then v_next end,
    'statistics_revision', v_revision,
    'limit', v_limit);
end $function$;

revoke all on function public.list_statistics_history(uuid, uuid, text, date, date, integer, timestamptz, text, bigint, uuid, boolean)
  from public, anon, service_role;
grant execute on function public.list_statistics_history(uuid, uuid, text, date, date, integer, timestamptz, text, bigint, uuid, boolean)
  to authenticated;

commit;

