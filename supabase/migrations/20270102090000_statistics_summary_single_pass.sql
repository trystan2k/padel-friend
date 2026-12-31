begin;

-- PAF-423 / U4: same summaries and daily buckets as 20261102101000, computed cheaper.
--
-- That version ran the whole aggregate twice (days, then lifetime) and merged relations and activity
-- through statistics_json_add, a recursive plpgsql call per fact row and key, inside the approval
-- transaction. Here one aggregate produces both (rollup over the played day), the JSON counters are
-- summed set-wise, and no function is called per fact row. Values, signature, grants, the changed-row
-- count and the delete/upsert domain are unchanged. No data changes, so no backfill.
create or replace function public.statistics_apply_summaries(p_players uuid[], p_communities uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  c_keys constant text := 'subject_kind, subject_a, subject_b, scope_kind, scope_id, match_type';
  c_vals constant text := 'subject_players, confirmed_groups, wins, losses, draws, incomplete_groups, '
    || 'competitive_groups, friendly_groups, sets_won, sets_lost, games_won, games_lost, straight_set_wins, '
    || 'straight_set_losses, three_set_groups, incomplete_decider_groups, deciding_set_wins, '
    || 'deciding_set_losses, first_set_won_groups, first_set_won_converted, first_set_lost_groups, '
    || 'first_set_lost_converted, rated_groups, rating_delta_sum, opponent_strength_sum, '
    || 'opponent_strength_groups, upset_wins, first_played_at, first_game_group_id, last_played_at, '
    || 'last_game_group_id, sequence, recent, extrema, relations, activity';
  v_excluded text := pg_catalog.regexp_replace(c_vals, '([a-z_]+)', 'excluded.\1', 'g');
  v_current text := pg_catalog.regexp_replace(c_vals, '([a-z_]+)', 't.\1', 'g');
  v_compute text;
  v_domain constant text := '($1 is null or (t.subject_kind <> ''community'' and t.subject_players && $1) '
    || 'or (t.subject_kind = ''community'' and t.subject_a = any ($2)))';
  v_changed integer := 0; n integer;
begin
  -- One row per subject x scope x match type x played day, plus one with played_day null (lifetime).
  v_compute := $sql$
    with cfg as (select (c.thresholds ->> 'upset_expected_score_max')::numeric as upset
                   from public.statistics_config c where c.active),
    g as (
      select f.* from public.statistics_group_facts f
       where $1 is null
          or f.community_id = any ($2)
          or exists (select 1 from public.statistics_participant_facts pf
                      where pf.game_group_id = f.game_group_id and pf.user_id = any ($1))
    ), u as (
      select 'player'::text as k, pf.user_id as a, public.statistics_nil_uuid() as b, array[pf.user_id] as players,
          pf.game_group_id as gid, pf.side, (pf.rating_calc_revision is not null) as rated,
          pf.rating_delta as delta, pf.expected_score as expected, pf.opponent_team_strength as opp_strength,
          pf.partner_id as partner, null::uuid as pair_id, null::uuid as opp_pair_id
        from public.statistics_participant_facts pf join g on g.game_group_id = pf.game_group_id
      union all
      select 'pair', pr.pair_id, public.statistics_nil_uuid(), array[pr.player_low, pr.player_high],
          pr.game_group_id, pr.side, (pr.rating_calc_revision is not null), null::numeric, pr.expected_score,
          pr.opponent_team_strength, null::uuid, pr.pair_id, pr.opponent_pair_id
        from public.statistics_pair_facts pr join g on g.game_group_id = pr.game_group_id
      union all
      select 'opponent', d.focal, d.other, array[d.focal, d.other], o.game_group_id, d.side,
          (d.delta is not null), d.delta, d.expected, d.strength, null::uuid, null::uuid, null::uuid
        from public.statistics_opponent_facts o join g on g.game_group_id = o.game_group_id
        cross join lateral (values
          (o.player_low, o.player_high, o.low_side, o.low_rating_delta, o.low_expected_score, o.low_opponent_strength),
          (o.player_high, o.player_low, case when o.low_side = 'team_a' then 'team_b' else 'team_a' end,
             o.high_rating_delta, o.high_expected_score, o.high_opponent_strength))
          d(focal, other, side, delta, expected, strength)
      union all
      select 'matchup', g.matchup_low_pair_id, g.matchup_high_pair_id,
          (select pg_catalog.array_agg(q order by q) from pg_catalog.unnest(g.team_a_players || g.team_b_players) q),
          g.game_group_id, g.matchup_low_side, false, null::numeric, null::numeric, null::numeric,
          null::uuid, null::uuid, null::uuid
        from g
      union all
      select 'community', g.community_id, public.statistics_nil_uuid(), '{}'::uuid[],
          g.game_group_id, 'team_a', false, null::numeric, null::numeric, null::numeric,
          null::uuid, null::uuid, null::uuid
        from g where $1 is null or g.community_id = any ($2)
    ), m as (
      select u.*, g.community_id, g.match_type,
          case when g.league_eligible then g.league_id end as league_id,
          g.played_at, g.played_day, g.quartet_id, g.matchup_id, g.team_a_players, g.team_b_players,
          g.team_a_pair_id, g.team_b_pair_id, g.three_set, g.incomplete_decider,
          -- Same text as statistics_utc_text, inlined to avoid one call per row.
          pg_catalog.to_char(g.played_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at_text,
          pg_catalog.date_trunc('week', g.played_day::timestamp)::date::text as week_key,
          pg_catalog.to_char(g.played_day, 'YYYY-MM') as month_key,
          case when g.classification = 'incomplete' then 'I' when g.classification = 'draw' then 'D'
               when u.k = 'community' then 'W' when g.classification = u.side then 'W' else 'L' end as outcome,
          case when u.k = 'community' then g.sets_a + g.sets_b when u.side = 'team_a' then g.sets_a else g.sets_b end as sets_w,
          case when u.k = 'community' then 0 when u.side = 'team_a' then g.sets_b else g.sets_a end as sets_l,
          case when u.k = 'community' then g.games_a + g.games_b when u.side = 'team_a' then g.games_a else g.games_b end as games_w,
          case when u.k = 'community' then 0 when u.side = 'team_a' then g.games_b else g.games_a end as games_l,
          case when u.k = 'community' then g.straight_winner is not null else g.straight_winner = u.side end as straight_w,
          (u.k <> 'community' and g.straight_winner is not null and g.straight_winner <> u.side) as straight_l,
          case when u.k = 'community' then g.deciding_winner is not null else g.deciding_winner = u.side end as dec_w,
          (u.k <> 'community' and g.deciding_winner is not null and g.deciding_winner <> u.side) as dec_l,
          (u.k <> 'community' and g.first_set_winner = u.side) as fs_won,
          (u.k <> 'community' and g.first_set_winner is not null and g.first_set_winner <> u.side) as fs_lost,
          (case when u.side = 'team_a' then g.team_b_players else g.team_a_players end)[1] as opp1,
          (case when u.side = 'team_a' then g.team_b_players else g.team_a_players end)[2] as opp2
        from u join g on g.game_group_id = u.gid
       where ($1 is null or u.k = 'community' or u.players && $1)
         and (u.k <> 'community' or $1 is null or g.community_id = any ($2))
    ), x as (
      select m.*, s.scope_kind, s.scope_id, t.mt
        from m
        cross join lateral (values ('all', public.statistics_nil_uuid()), ('community', m.community_id),
          ('league', m.league_id)) s(scope_kind, scope_id)
        cross join lateral (values ('all'), (m.match_type)) t(mt)
       where s.scope_id is not null and not (m.k = 'community' and s.scope_kind = 'all')
    ),
    -- relations ('r') and activity ('a') counters: one row per (group key, category, key) and day.
    -- w/l/d are null where the entry counts games only.
    counted as (
      select x.k, x.a, x.b, x.scope_kind, x.scope_id, x.mt, e.doc, e.cat, e.key, x.played_day,
          pg_catalog.count(*) as g,
          pg_catalog.sum(case when e.wld then (x.outcome = 'W')::integer end) as w,
          pg_catalog.sum(case when e.wld then (x.outcome = 'L')::integer end) as l,
          pg_catalog.sum(case when e.wld then (x.outcome = 'D')::integer end) as d
        from x
        cross join lateral (values
          ('r', 'partners', case when x.k = 'player' then x.partner::text end, true),
          ('r', 'opponents', case when x.k = 'player' then x.opp1::text end, true),
          ('r', 'opponents', case when x.k = 'player' then x.opp2::text end, true),
          ('r', 'pairs', case when x.k = 'player' then
             (case when x.side = 'team_a' then x.team_a_pair_id else x.team_b_pair_id end)::text end, true),
          ('r', 'opponent_pairs', case when x.k = 'pair' then x.opp_pair_id::text end, true),
          ('r', 'combos', case when x.k in ('player', 'community') then x.quartet_id::text end, false),
          ('r', 'matchups', case when x.k in ('player', 'pair', 'community') then x.matchup_id::text end, false),
          ('r', 'players', case when x.k = 'community' then x.team_a_players[1]::text end, false),
          ('r', 'players', case when x.k = 'community' then x.team_a_players[2]::text end, false),
          ('r', 'players', case when x.k = 'community' then x.team_b_players[1]::text end, false),
          ('r', 'players', case when x.k = 'community' then x.team_b_players[2]::text end, false),
          ('r', 'pairs', case when x.k = 'community' then x.team_a_pair_id::text end, false),
          ('r', 'pairs', case when x.k = 'community' then x.team_b_pair_id::text end, false),
          ('r', 'leagues', x.league_id::text, false),
          ('a', 'weeks', x.week_key, false),
          ('a', 'months', x.month_key, false)
        ) e(doc, cat, key, wld)
       where e.key is not null
       group by x.k, x.a, x.b, x.scope_kind, x.scope_id, x.mt, e.doc, e.cat, e.key, rollup (x.played_day)
    ),
    categories as (
      select c.k, c.a, c.b, c.scope_kind, c.scope_id, c.mt, c.played_day, c.doc, c.cat,
          pg_catalog.jsonb_object_agg(c.key, case
            when c.doc = 'a' then pg_catalog.to_jsonb(c.g)
            when c.w is null then pg_catalog.jsonb_build_object('g', c.g)
            else pg_catalog.jsonb_build_object('g', c.g, 'w', c.w, 'l', c.l, 'd', c.d) end) as entries
        from counted c
       group by c.k, c.a, c.b, c.scope_kind, c.scope_id, c.mt, c.played_day, c.doc, c.cat
    ),
    documents as (
      select c.k, c.a, c.b, c.scope_kind, c.scope_id, c.mt, c.played_day,
          pg_catalog.jsonb_object_agg(c.cat, c.entries) filter (where c.doc = 'r') as relations,
          pg_catalog.jsonb_object_agg(c.cat, c.entries) filter (where c.doc = 'a') as activity
        from categories c
       group by c.k, c.a, c.b, c.scope_kind, c.scope_id, c.mt, c.played_day
    ),
    totals as (
      select x.k as subject_kind, x.a as subject_a, x.b as subject_b, x.scope_kind, x.scope_id, x.mt as match_type,
          x.played_day, x.players as subject_players,
          pg_catalog.count(*)::integer as confirmed_groups,
          (pg_catalog.count(*) filter (where x.outcome = 'W'))::integer as wins,
          (pg_catalog.count(*) filter (where x.outcome = 'L'))::integer as losses,
          (pg_catalog.count(*) filter (where x.outcome = 'D'))::integer as draws,
          (pg_catalog.count(*) filter (where x.outcome = 'I'))::integer as incomplete_groups,
          (pg_catalog.count(*) filter (where x.match_type = 'competitive'))::integer as competitive_groups,
          (pg_catalog.count(*) filter (where x.match_type = 'friendly'))::integer as friendly_groups,
          pg_catalog.sum(x.sets_w)::integer as sets_won, pg_catalog.sum(x.sets_l)::integer as sets_lost,
          pg_catalog.sum(x.games_w)::integer as games_won, pg_catalog.sum(x.games_l)::integer as games_lost,
          (pg_catalog.count(*) filter (where x.straight_w))::integer as straight_set_wins,
          (pg_catalog.count(*) filter (where x.straight_l))::integer as straight_set_losses,
          (pg_catalog.count(*) filter (where x.three_set))::integer as three_set_groups,
          (pg_catalog.count(*) filter (where x.incomplete_decider))::integer as incomplete_decider_groups,
          (pg_catalog.count(*) filter (where x.dec_w))::integer as deciding_set_wins,
          (pg_catalog.count(*) filter (where x.dec_l))::integer as deciding_set_losses,
          (pg_catalog.count(*) filter (where x.fs_won and x.outcome <> 'I'))::integer as first_set_won_groups,
          (pg_catalog.count(*) filter (where x.fs_won and x.outcome = 'W'))::integer as first_set_won_converted,
          (pg_catalog.count(*) filter (where x.fs_lost and x.outcome <> 'I'))::integer as first_set_lost_groups,
          (pg_catalog.count(*) filter (where x.fs_lost and x.outcome = 'W'))::integer as first_set_lost_converted,
          (pg_catalog.count(*) filter (where x.rated))::integer as rated_groups,
          coalesce(pg_catalog.sum(x.delta) filter (where x.rated), 0) as rating_delta_sum,
          coalesce(pg_catalog.sum(x.opp_strength) filter (where x.opp_strength is not null), 0) as opponent_strength_sum,
          (pg_catalog.count(*) filter (where x.opp_strength is not null))::integer as opponent_strength_groups,
          (pg_catalog.count(*) filter (where x.outcome = 'W' and x.expected is not null
            and x.expected <= (select upset from cfg)))::integer as upset_wins,
          pg_catalog.min(x.played_at) as first_played_at,
          (pg_catalog.array_agg(x.gid order by x.played_at, x.gid))[1] as first_game_group_id,
          pg_catalog.max(x.played_at) as last_played_at,
          (pg_catalog.array_agg(x.gid order by x.played_at desc, x.gid desc))[1] as last_game_group_id,
          public.statistics_seq_from(coalesce(pg_catalog.string_agg(x.outcome, '' order by x.played_at, x.gid)
            filter (where x.outcome <> 'I'), '')) as sequence,
          public.statistics_recent(coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('g', x.gid, 'o', x.outcome,
            'at', x.at_text) order by x.played_at, x.gid) filter (where x.outcome <> 'I'), '[]'::jsonb)) as recent,
          -- Extremum candidates, shaped as statistics_cand builds them.
          pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
            'cleanest_win', (pg_catalog.array_agg(pg_catalog.jsonb_build_object('k', -(x.games_w - x.games_l)::numeric,
              'v', (x.games_w - x.games_l)::numeric, 'at', x.at_text, 'g', x.gid)
              order by -(x.games_w - x.games_l), x.played_at, x.gid) filter (where x.outcome = 'W' and x.k <> 'community'))[1],
            'closest_win', (pg_catalog.array_agg(pg_catalog.jsonb_build_object('k', abs(x.games_w - x.games_l)::numeric,
              'v', (x.games_w - x.games_l)::numeric, 'at', x.at_text, 'g', x.gid)
              order by abs(x.games_w - x.games_l), x.played_at, x.gid) filter (where x.outcome = 'W' and x.k <> 'community'))[1],
            'biggest_gain', (pg_catalog.array_agg(pg_catalog.jsonb_build_object('k', -x.delta, 'v', x.delta, 'at', x.at_text, 'g', x.gid)
              order by -x.delta, x.played_at, x.gid) filter (where x.rated and x.delta > 0))[1],
            'biggest_loss', (pg_catalog.array_agg(pg_catalog.jsonb_build_object('k', x.delta, 'v', x.delta, 'at', x.at_text, 'g', x.gid)
              order by x.delta, x.played_at, x.gid) filter (where x.rated and x.delta < 0))[1],
            'strongest_upset', (pg_catalog.array_agg(pg_catalog.jsonb_build_object('k', x.expected, 'v', x.expected, 'at', x.at_text, 'g', x.gid)
              order by x.expected, x.played_at, x.gid) filter (where x.outcome = 'W' and x.expected is not null))[1],
            'toughest_loss', (pg_catalog.array_agg(pg_catalog.jsonb_build_object('k', -x.expected, 'v', x.expected, 'at', x.at_text, 'g', x.gid)
              order by -x.expected, x.played_at, x.gid) filter (where x.outcome = 'L' and x.expected is not null))[1]
          )) as extrema
        from x
       group by x.k, x.a, x.b, x.scope_kind, x.scope_id, x.mt, x.players, rollup (x.played_day)
    )
    select t.*, coalesce(d.relations, '{}'::jsonb) as relations, coalesce(d.activity, '{}'::jsonb) as activity
      from totals t
      -- Every row has activity, so both sides always match and this is an inner join in effect. It is
      -- written FULL because Postgres cannot plan that as a nested loop, which a low row estimate (a
      -- freshly seeded database) would otherwise choose over thousands of rows on each side.
      -- played_day is never null in the facts, so 'infinity' safely stands for the lifetime row.
      full join documents d on d.k = t.subject_kind and d.a = t.subject_a and d.b = t.subject_b
        and d.scope_kind = t.scope_kind and d.scope_id = t.scope_id and d.mt = t.match_type
        and coalesce(d.played_day, 'infinity'::date) = coalesce(t.played_day, 'infinity'::date)
  $sql$;

  create temporary table if not exists pg_temp.statistics_expected
    (like public.statistics_scope_summaries including defaults, played_day date) on commit drop;
  truncate pg_temp.statistics_expected;

  execute 'insert into pg_temp.statistics_expected (' || c_keys || ', played_day, ' || c_vals
    || ') select ' || c_keys || ', played_day, ' || c_vals || ' from (' || v_compute || ') q'
    using p_players, p_communities;

  -- Daily buckets.
  execute 'delete from public.statistics_daily_buckets t where ' || v_domain
    || ' and not exists (select 1 from pg_temp.statistics_expected e where (e.subject_kind, e.subject_a, e.subject_b, '
    || 'e.scope_kind, e.scope_id, e.match_type, e.played_day) = (t.subject_kind, t.subject_a, t.subject_b, t.scope_kind, '
    || 't.scope_id, t.match_type, t.played_day))' using p_players, p_communities;
  get diagnostics n = row_count; v_changed := v_changed + n;
  execute 'insert into public.statistics_daily_buckets as t (' || c_keys || ', played_day, ' || c_vals || ') select '
    || c_keys || ', played_day, ' || c_vals || ' from pg_temp.statistics_expected where played_day is not null '
    || 'on conflict (subject_kind, subject_a, subject_b, scope_kind, scope_id, match_type, played_day) do update set '
    || (select pg_catalog.string_agg(c || ' = excluded.' || c, ', ')
          from pg_catalog.unnest(pg_catalog.string_to_array(pg_catalog.replace(c_vals, ' ', ''), ',')) c)
    || ', updated_at = pg_catalog.clock_timestamp() where (' || v_current || ') is distinct from (' || v_excluded || ')';
  get diagnostics n = row_count; v_changed := v_changed + n;

  -- Lifetime summaries.
  execute 'delete from public.statistics_scope_summaries t where ' || v_domain
    || ' and not exists (select 1 from pg_temp.statistics_expected e where e.played_day is null and (e.subject_kind, '
    || 'e.subject_a, e.subject_b, e.scope_kind, e.scope_id, e.match_type) = (t.subject_kind, t.subject_a, t.subject_b, '
    || 't.scope_kind, t.scope_id, t.match_type))'
    using p_players, p_communities;
  get diagnostics n = row_count; v_changed := v_changed + n;
  execute 'insert into public.statistics_scope_summaries as t (' || c_keys || ', ' || c_vals || ') select '
    || c_keys || ', ' || c_vals || ' from pg_temp.statistics_expected where played_day is null '
    || 'on conflict (subject_kind, subject_a, subject_b, scope_kind, scope_id, match_type) do update set '
    || (select pg_catalog.string_agg(c || ' = excluded.' || c, ', ')
          from pg_catalog.unnest(pg_catalog.string_to_array(pg_catalog.replace(c_vals, ' ', ''), ',')) c)
    || ', updated_at = pg_catalog.clock_timestamp() where (' || v_current || ') is distinct from (' || v_excluded || ')';
  get diagnostics n = row_count; v_changed := v_changed + n;
  return v_changed;
end $$;

commit;
