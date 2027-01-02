begin;

-- PAF-331: full member ranking of a community, and one ordering rule for the skill rank.
--
-- statistics_rank_compute (the history) now ranks by level only, reads the admin level correction the way
-- rating_summary_at does (a checkpoint not older than the last match wins; its revision is a boundary), and
-- treats every ranking as proven: only members with a level are ranked, so one member without a level no
-- longer hides everybody's place. The stored history is rebuilt by 20270104100000.
--
-- The patch starts from the live definition and refuses to apply when an expected text is not there once.
do $patch$
declare
  v_def text;
  r record;
begin
  v_def := pg_catalog.pg_get_functiondef('public.statistics_rank_compute(uuid)'::regprocedure);
  for r in
    select * from (values
    -- Correction revisions are revisions of the player.
    ($q$      join public.player_rating_event_sources s on s.rating_event_id = e.id
  ), rev_at as ($q$,
     $q$      join public.player_rating_event_sources s on s.rating_event_id = e.id
    union
    select a.user_id, s.projection_revision
      from players p
      join public.player_rating_admin_adjustments a on a.user_id = p.user_id
      join public.player_rating_adjustment_states s on s.adjustment_id = a.id
  ), rev_at as ($q$),
    -- ... and have an instant, so they are boundaries.
    ($q$        select s.recorded_at from public.player_rating_event_sources s where s.projection_revision = r.revision) t) as at$q$,
     $q$        select s.recorded_at from public.player_rating_event_sources s where s.projection_revision = r.revision
        union all
        select s.created_at from public.player_rating_adjustment_states s where s.projection_revision = r.revision) t) as at$q$),
    ($q$    select pr.user_id, pr.revision, l.rating_event_id, l.level, l.reliability
      from p_revs pr$q$,
     $q$    select pr.user_id, pr.revision,
        case when cp.adjustment_id is null then l.rating_event_id end as rating_event_id,
        cp.adjustment_id,
        case when cp.adjustment_id is null then l.level else cp.level end as level,
        case when cp.adjustment_id is null then l.reliability else cp.reliability end as reliability
      from p_revs pr$q$),
    ($q$        select e.id as rating_event_id, c.after_display_level as level, c.after_reliability_percent as reliability
          from public.player_rating_events e$q$,
     $q$        select e.id as rating_event_id, c.after_display_level as level, c.after_reliability_percent as reliability,
            es.played_at, e.game_group_id
          from public.player_rating_events e$q$),
    ($q$         order by es.played_at desc, e.game_group_id desc limit 1) l on true$q$,
     $q$         order by es.played_at desc, e.game_group_id desc limit 1) l on true
      left join lateral (
        select x.* from (
          select a.id as adjustment_id, a.boundary_played_at, a.boundary_group_id,
              s.display_level as level, s.reliability_percent as reliability
            from public.player_rating_admin_adjustments a
            cross join lateral (select k.* from public.player_rating_adjustment_states k
                where k.adjustment_id = a.id and k.projection_revision <= pr.revision
                order by k.projection_revision desc limit 1) s
           where a.user_id = pr.user_id and a.projection_revision <= pr.revision
           order by a.boundary_played_at desc, a.boundary_group_id desc, a.projection_revision desc limit 1) x
         where l.rating_event_id is null
            or (x.boundary_played_at, x.boundary_group_id) >= (l.played_at, l.game_group_id)) cp on true$q$),
    -- The source stays 'ledger' for a correction: the live app decodes only 'ledger' and 'initialization'.
    ($q$        case when led.level is not null then pg_catalog.jsonb_build_object(
               'source', 'ledger', $q$,
     $q$        case when led.adjustment_id is not null then pg_catalog.jsonb_build_object(
               'source', 'ledger', 'adjustmentId', led.adjustment_id, 'ratingRevision', led.revision)
             when led.level is not null then pg_catalog.jsonb_build_object(
               'source', 'ledger', $q$),
    ($q$order by (s.reliability >= 100) desc nulls last, s.level desc) as place,$q$,
     $q$order by s.level desc) as place,$q$),
    ($q$  ), bound_complete as (
    select s.at, pg_catalog.bool_and(s.level is not null) as complete from state s group by s.at
  ), grid as ($q$,
     $q$  ), grid as ($q$),
    ($q$    select b.at, b.refs, p.user_id, coalesce(bc.complete, true) as complete$q$,
     $q$    select b.at, b.refs, p.user_id, true as complete$q$),
    ($q$
      left join bound_complete bc on bc.at = b.at$q$,
     $q$$q$)
    ) as t(needle, replacement)
  loop
    if (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, r.needle, '')))
        <> pg_catalog.length(r.needle) then
      raise exception 'Unexpected statistics_rank_compute definition; refusing to patch (%)',
        pg_catalog.left(r.needle, 60);
    end if;
    v_def := pg_catalog.replace(v_def, r.needle, r.replacement);
  end loop;
  execute v_def;
end $patch$;

-- One page of the ranking: current levels decide the place, the stored history decides the movement.
create function public.get_community_skill_ranking(
  p_community_id uuid, p_after_level numeric default null, p_after_id uuid default null,
  p_limit integer default 50)
returns jsonb
language plpgsql stable security definer set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
declare
  v_uid uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_uid is null or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception using errcode = '28000', message = 'UNAUTHENTICATED';
  end if;
  perform public.assert_actor_not_provisional();
  if p_community_id is null or not public.is_community_member(p_community_id) then
    raise exception using errcode = '42501', message = 'RANKING_FORBIDDEN';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 or (p_after_level is null) <> (p_after_id is null) then
    raise exception using errcode = '22023', message = 'RANKING_INVALID_INPUT';
  end if;
  with members as materialized (
    select m.user_id, g.display_level as level, g.reliability_percent as reliability,
        g.confirmed_competitive_game_groups as matches
      from public.community_members m
      left join public.global_player_ratings g on g.user_id = m.user_id
     where m.community_id = p_community_id and m.status = 'active'
       and m.valid_from <= now() and (m.valid_until is null or m.valid_until > now())
       and not exists (select 1 from public.participant_identities w
                        where w.id = m.user_id and w.state = 'withdrawn')
  ), ranked as materialized (
    select x.user_id, x.level, x.reliability, x.matches,
        (pg_catalog.rank() over (order by x.level desc))::integer as place
      from members x where x.level is not null
  ), page as materialized (
    -- One extra row tells whether another page exists.
    select r.* from ranked r
     where p_after_id is null or r.level < p_after_level
        or (r.level = p_after_level and r.user_id > p_after_id)
     order by r.level desc, r.user_id limit p_limit + 1
  ), me as (
    -- The caller and the neighbours come with the first page only.
    select r.* from ranked r where r.user_id = v_uid and p_after_id is null
  ), wanted as (
    (select 'entry' as slot, p.* from page p order by p.level desc, p.user_id limit p_limit)
    union all
    select 'self', me.* from me
    union all
    (select 'ahead', r.* from ranked r join me on r.place < me.place order by r.level, r.user_id desc limit 1)
    union all
    (select 'behind', r.* from ranked r join me on r.place > me.place order by r.level desc, r.user_id limit 1)
    union all
    (select 'tied', r.* from ranked r join me on r.place = me.place and r.user_id <> me.user_id
      order by r.user_id limit 1)
  ), shown as (
    select w.slot, w.level, w.user_id, pg_catalog.jsonb_build_object(
        'player_id', privacy_internal.participant_ref(w.user_id, p_community_id),
        'display_name', p.display_name,
        'position', w.place,
        'level', w.level,
        'provisional', w.reliability < 50,
        'competitive_matches', w.matches,
        -- Positive is up. Null: no earlier ranked place is recorded.
        'movement', h.skill_rank - w.place,
        'is_self', w.user_id = v_uid) as entry
      from wanted w
      left join public.player_profiles p on p.user_id = w.user_id
      -- The previous ranked place: the second newest ranked transition, as Home reads it.
      left join lateral (
        select t.skill_rank from public.statistics_rank_transitions t
         where t.community_id = p_community_id and t.player_id = w.user_id
           and t.status = 'ranked' and t.complete
         order by t.effective_from desc offset 1 limit 1) h on true
  )
  select pg_catalog.jsonb_build_object(
      'total', (select pg_catalog.count(*) from ranked),
      'unranked', (select pg_catalog.count(*) from members x where x.level is null),
      'entries', coalesce((select pg_catalog.jsonb_agg(s.entry order by s.level desc, s.user_id)
          from shown s where s.slot = 'entry'), '[]'::jsonb),
      'self', (select s.entry from shown s where s.slot = 'self'),
      'ahead', (select s.entry from shown s where s.slot = 'ahead'),
      'behind', (select s.entry from shown s where s.slot = 'behind'),
      'tied', (select s.entry from shown s where s.slot = 'tied'),
      'next_cursor', case when (select pg_catalog.count(*) from page) > p_limit then
        (select pg_catalog.jsonb_build_object('level', p.level, 'player_id', p.user_id)
           from page p order by p.level desc, p.user_id offset p_limit - 1 limit 1) end)
    into v_result;
  return v_result;
end $$;
revoke all on function public.get_community_skill_ranking(uuid, numeric, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.get_community_skill_ranking(uuid, numeric, uuid, integer) to authenticated;

commit;
