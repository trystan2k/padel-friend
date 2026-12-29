begin;

-- PAF-293: get_match_event also returns the saved venue's street address.
-- The function exists only as a chain of patches, so this patches the live text too. The key is appended as its own
-- object because the long jsonb_build_object call is close to the 100 argument limit.
-- The match keeps its own copy of the venue name and map link: a venue renamed or moved after the match was created
-- no longer matches and shows no address. Archived venues still do, the match is still played there.

do $patch$
declare
  v_def text; v_count integer;
  v_old constant text := ' || public.match_event_competition(e.id)';
  v_added constant text := $q$ || pg_catalog.jsonb_build_object('venue_address', (select sv.address from public.community_venues sv where sv.id = e.saved_venue_id and sv.name = e.venue_name and sv.maps_url = e.maps_url))$q$;
begin
  v_def := pg_catalog.pg_get_functiondef('public.get_match_event(uuid)'::regprocedure);
  v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Cannot patch get_match_event: expected 1 occurrence, found % of [%]', v_count, v_old;
  end if;
  execute pg_catalog.replace(v_def, v_old, v_old || v_added);
end $patch$;

commit;
