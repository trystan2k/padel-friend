-- Synthetic sample data for the on-demand PR preview (docs/preview-runbook.md). Never used locally
-- or in production: scripts/preview-database.mjs applies it, from the PR head, right after wiping
-- the preview database and creating the four preview.playerN@example.com accounts.
-- It goes through the app's own RPCs, so schema changes that break it show up in
-- test/preview-seed.integration.test.ts. Keep it a single statement.
do $$
declare
  v_players uuid[];
  v_names text[] := array['Ana Preview', 'Bruno Preview', 'Carla Preview', 'Diego Preview'];
  v_sides text[] := array['LEFT', 'RIGHT', 'EITHER', 'LEFT'];
  v_levels numeric[] := array[3.5, 3.0, 4.0, 2.5];
  v_community uuid;
  v_venue uuid;
  v_match uuid;
  v_day integer;
  i integer;
begin
  select array_agg(u.id order by n.i) into v_players
    from generate_series(1, 4) as n(i)
    join auth.users u on u.email = 'preview.player' || n.i || '@example.com';
  if coalesce(array_length(v_players, 1), 0) <> 4 then
    raise exception 'Preview sample accounts are missing';
  end if;

  -- The RPCs read the caller from the request claims.
  for i in 1..4 loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_players[i], 'role', 'authenticated')::text, true);
    perform public.onboard_player_with_availability(v_names[i], v_sides[i], v_levels[i]);
  end loop;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_players[1], 'role', 'authenticated')::text, true);
  v_community := public.create_community(
    p_name => 'Preview Padel Club',
    p_visibility => 'public',
    p_join_policy => 'instant',
    p_description => 'Sample community for pull request previews.',
    p_city_label => 'Madrid');
  select v.id into v_venue
    from public.add_community_venue(v_community, 'Preview Court', '1 Sample Street') as v;

  for i in 2..4 loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_players[i], 'role', 'authenticated')::text, true);
    perform public.join_public_community(v_community);
  end loop;

  -- Two upcoming matches organised by the first player, each with one other player registered.
  -- Publication requires an uploaded photo. SQL cannot upload one and a photo-less match renders
  -- fine, so that one check is off for these two rows (transactional, restored below).
  alter table public.match_events disable trigger lock_match_photo_publication;
  foreach v_day in array array[3, 10] loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_players[1], 'role', 'authenticated')::text, true);
    v_match := public.publish_match_event(gen_random_uuid(), jsonb_build_object(
      'community_id', v_community,
      'date', to_char(current_date + v_day, 'YYYY-MM-DD'),
      'start_time', '19:00',
      'event_type', case v_day when 3 then 'competitive' else 'friendly' end,
      'visibility', 'community_open',
      'team_assignment_mode', 'POST_MATCH_TEAMS',
      'venue_name', 'Preview Court',
      'maps_url', 'https://www.google.com/maps/search/Madrid',
      'saved_venue_id', v_venue,
      'maximum_registrations', 4,
      'duration_minutes', 90), '{}');

    perform set_config('request.jwt.claims',
      json_build_object('sub', v_players[2], 'role', 'authenticated')::text, true);
    perform public.submit_match_registration(v_match);
  end loop;
  -- Run deferred triggers now: ALTER TABLE refuses a table with pending trigger events.
  set constraints all immediate;
  alter table public.match_events enable trigger lock_match_photo_publication;
end $$;
