-- One open match organized by preview.player1, in its own community, for scenario 01.
do $seed$
declare v_owner uuid; v_community uuid;
begin
  select id into v_owner from auth.users where email = 'preview.player1@example.com';
  if v_owner is null then raise exception 'missing sample account'; end if;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  v_community := public.create_community(p_name => 'Verify 424 Club',
    p_visibility => 'private'::public.community_visibility,
    p_join_policy => 'instant'::public.community_join_policy, p_city_label => 'Madrid');
  -- SQL cannot upload the publication photo.
  set constraints all immediate;
  alter table public.match_events disable trigger lock_match_photo_publication;
  set constraints all deferred;
  perform public.publish_match_event(gen_random_uuid(), jsonb_build_object(
    'community_id', v_community,
    'date', to_char((now() at time zone 'Europe/Madrid')::date + 5, 'YYYY-MM-DD'),
    'start_time', '19:00',
    'event_type', 'friendly',
    'visibility', 'community_open',
    'team_assignment_mode', 'POST_MATCH_TEAMS',
    'venue_name', 'Verify 424 Court',
    'maps_url', 'https://www.google.com/maps/search/Madrid',
    'duration_minutes', 90), array[]::uuid[]);
  set constraints all immediate;
  alter table public.match_events enable trigger lock_match_photo_publication;
  set constraints all deferred;
end $seed$;
