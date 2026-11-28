begin;

-- PAF-199 Codex re-review round 2 (F58, F59).
--   F58  organizer projections return a scope-local participant reference instead of the stable tombstone id
--   F59  design (a): a pending/disputed competitive result survives the erasure of a team member and can still be
--        confirmed by the others. Erasure cannot "settle" the proposal: its status set is closed
--        (pending/disputed/confirmed), results are protected, and inventing a void state (or an approval) would change
--        the protected-result lifecycle every reader depends on. Instead the tombstone keeps the retained anonymized
--        inputs it already owns (its rating initialization), and the confirmation uses the merged-stream replay, which
--        reconstructs the withdrawn identity's contribution from those inputs only. No live rating row is ever
--        materialized for a tombstone.

do $patch$
declare
  r record; v_oid oid; v_def text; v_count integer; v_ns regnamespace;
begin
  for r in select * from (values
    -- F58: get_match_event / list_match_events organizer id (live organizer keeps the real uuid, text-identical in json).
    ('public', 'get_match_event',
      $q$'creator_id',e.created_by,$q$,
      $q$'creator_id',privacy_internal.participant_ref(e.created_by, e.id),$q$, 1),
    ('public', 'list_match_events',
      $q$'creator_id',e.created_by,$q$,
      $q$'creator_id',privacy_internal.participant_ref(e.created_by, e.id),$q$, 1),
    -- F59: keep the initialization of a subject who is part of a still-open competitive result.
    ('privacy_internal', 'account_erasure_execute',
      $q$      and not exists (select 1 from public.player_rating_admin_adjustments x where x.user_id = p_subject) then$q$,
      $q$      and not exists (select 1 from public.player_rating_admin_adjustments x where x.user_id = p_subject)
      -- A pending/disputed result can still be confirmed by the other players: its replay needs this initialization.
      and not exists (select 1 from public.match_event_result_proposals pp
        join public.match_event_result_proposal_versions pv on pv.proposal_id = pp.id and pv.version = pp.active_version
        where pp.status in ('pending', 'disputed') and pg_catalog.strpos(pv.teams::text, p_subject::text) > 0) then$q$, 1),
    -- F59: the tail fast path needs four LIVE rating rows; a withdrawn member sends the group through the replay.
    ('public', 'project_confirmed_rating_group_core',
      $q$    and not exists (select 1 from public.player_rating_admin_adjustments a
      where (a.boundary_played_at, a.boundary_group_id) >= (v_group.played_at, v_group.game_group_id))$q$,
      $q$    and not exists (select 1 from public.player_rating_admin_adjustments a
      where (a.boundary_played_at, a.boundary_group_id) >= (v_group.played_at, v_group.game_group_id))
    and not exists (select 1 from public.participant_identities w where w.state = 'withdrawn'
      and w.id::text in (v_group.teams -> 'team_a' ->> 0, v_group.teams -> 'team_a' ->> 1,
        v_group.teams -> 'team_b' ->> 0, v_group.teams -> 'team_b' ->> 1))$q$, 1),
    -- F59: the ledger event of a withdrawn member of an already submitted result is a historical fact (the identity
    -- is in the retained proposal teams), not new participation.
    ('public', 'guard_live_participant_reference',
      $q$            where x.league_id = (pg_catalog.to_jsonb(new) ->> 'league_id')::uuid and x.user_id = v_new::uuid)) then$q$,
      $q$            where x.league_id = (pg_catalog.to_jsonb(new) ->> 'league_id')::uuid and x.user_id = v_new::uuid))
        and not (tg_op = 'INSERT' and tg_table_name = 'player_rating_events'
          and exists (select 1 from public.match_event_result_proposal_versions pv
            where pv.proposal_id = (pg_catalog.to_jsonb(new) ->> 'game_group_id')::uuid
              and pg_catalog.strpos(pv.teams::text, v_new) > 0)) then$q$, 1),
    -- F59: a withdrawn recipient has no inbox (persist_notification returns null); the result link needs a notification.
    ('public', 'persist_match_result_notification',
      $q$    p_community_id
  );

  insert into public.notification_result_links($q$,
      $q$    p_community_id
  );
  if v_notification_id is null then return null; end if;

  insert into public.notification_result_links($q$, 1)
  ) as t(ns, fn, old_text, new_text, expected) loop
    v_ns := r.ns::regnamespace;
    select p.oid into v_oid from pg_catalog.pg_proc p where p.pronamespace = v_ns and p.proname = r.fn;
    v_def := pg_catalog.pg_get_functiondef(v_oid);
    v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, r.old_text, ''))) / pg_catalog.length(r.old_text);
    if v_count <> r.expected then
      raise exception 'Cannot patch %: expected % occurrence(s), found % of [%]', r.fn, r.expected, v_count, pg_catalog.left(r.old_text, 60);
    end if;
    execute pg_catalog.replace(v_def, r.old_text, r.new_text);
  end loop;
end $patch$;

commit;
