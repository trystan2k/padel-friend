begin;

-- PAF-199 F64: a counter row of a withdrawn identity is earned history by construction. A withdrawn subject cannot join new
-- matches (registration / invite / membership guards still reject it), so the only writer of league_player_counters for such an
-- identity is the trusted rebuild of CONFIRMED results. The F56 filter ("only update an existing row") discarded the counters of a
-- player erased before the first confirmation, so standings (materialized counters) and get_league_counters (canonical) disagreed.
-- The guard therefore no longer applies to league_player_counters, and the rebuild upserts every canonical row.
do $patch$
declare
  r record; v_oid oid; v_def text; v_count integer; v_ns regnamespace;
begin
  for r in select * from (values
    ('public', 'guard_live_participant_reference',
      $q$        -- The upsert of an EXISTING counter row (a trusted rebuild updating historical facts) is no new participation.
        and not (tg_op = 'INSERT' and tg_table_name = 'league_player_counters'
          and exists (select 1 from public.league_player_counters x
            where x.league_id = (pg_catalog.to_jsonb(new) ->> 'league_id')::uuid and x.user_id = v_new::uuid))$q$,
      $q$        -- A counter row of a withdrawn identity is earned history (written only by the confirmed-results rebuild).
        and tg_table_name <> 'league_player_counters'$q$, 1),
    ('public', 'league_rebuild_counters_core',
      $q$     -- A withdrawn identity never gets a FRESH counter row (no resurrected participation); an existing row is updated.
     where not exists (select 1 from public.participant_identities w where w.id = t.user_id and w.state = 'withdrawn')
        or exists (select 1 from public.league_player_counters x where x.league_id = p_league_id and x.user_id = t.user_id)
$q$,
      $q$$q$, 1)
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
