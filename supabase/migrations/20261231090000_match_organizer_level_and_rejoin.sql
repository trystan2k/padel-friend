begin;

-- PAF-411: the level range of a new match includes the organizer's level, and an organizer who comes back is
-- seated directly. Only the organizer decides requests and never their own, so a pending one was a dead end.
-- Both functions exist only as chains of patches, so this patches the live text too.
-- The range is set at publication only: edit_match_event accepts no level field, so matches that already
-- exclude their organizer stay editable. A replay returns before the check.

do $patch$
declare
  v_sig text; v_anchor text; v_patched text; v_def text; v_count integer;
begin
  for v_sig, v_anchor, v_patched in select * from (values
    ('public.publish_match_event(uuid,jsonb,uuid[])',
     'perform public.assert_match_league_binding(v_community, v_league, v_start,',
     $q$if v_restriction_enabled and v_creator_level is not null and v_creator_level not between v_min_level and v_max_level then
    raise exception using errcode='23514', message='MATCH_LEVEL_EXCLUDES_ORGANIZER';
  end if;
  perform public.assert_match_league_binding(v_community, v_league, v_start,$q$),
    ('public.submit_match_registration_locked(uuid,uuid)',
     'select * into v_row from public.match_event_registrations where match_event_id=p_match_event_id and user_id=p_actor_id;',
     $q$if p_actor_id=v_event.created_by then v_accepted:=true; end if;
  select * into v_row from public.match_event_registrations where match_event_id=p_match_event_id and user_id=p_actor_id;$q$)
  ) x(signature, anchor, patched) loop
    v_def := pg_catalog.pg_get_functiondef(v_sig::regprocedure);
    v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_anchor, ''))) / pg_catalog.length(v_anchor);
    if v_count <> 1 then
      raise exception 'Cannot patch %: expected 1 occurrence, found % of [%]', v_sig, v_count, v_anchor;
    end if;
    execute pg_catalog.replace(v_def, v_anchor, v_patched);
  end loop;
end $patch$;

commit;
