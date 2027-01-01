-- Helpers for this issue's seed files. They live in their own schema, unreachable through the API.
do $seed$
begin
  create schema verify_paf309;
  revoke all on schema verify_paf309 from public, anon, authenticated;

  create function verify_paf309.uid(p_name text) returns uuid language sql as $f$
    select id from auth.users where email = 'verify.' || p_name || '@example.com'
  $f$;

  -- The RPCs read the caller from the request claims.
  create function verify_paf309.as_user(p_name text) returns uuid language plpgsql as $f$
  declare v uuid := verify_paf309.uid(p_name);
  begin
    if v is null then raise exception 'missing account %', p_name; end if;
    perform set_config('request.jwt.claims',
      json_build_object('sub', v, 'role', 'authenticated')::text, true);
    return v;
  end $f$;

  create function verify_paf309.onboard(p_name text, p_display text, p_level numeric)
  returns void language plpgsql as $f$
  begin
    perform verify_paf309.as_user(p_name);
    perform public.onboard_player_with_availability(p_display, 'EITHER', p_level);
  end $f$;

  -- Onboarding always rates a player, so a player without a level is a profile written directly.
  create function verify_paf309.onboard_unrated(p_name text, p_display text)
  returns void language plpgsql as $f$
  begin
    insert into public.player_profiles (user_id, display_name, preferred_side)
      values (verify_paf309.uid(p_name), p_display, 'EITHER');
  end $f$;

  create function verify_paf309.community(p_owner text, p_name text, p_members text[],
    p_visibility text default 'public')
  returns uuid language plpgsql as $f$
  declare v uuid; m text;
  begin
    perform verify_paf309.as_user(p_owner);
    v := public.create_community(p_name => p_name,
      p_visibility => p_visibility::public.community_visibility,
      p_join_policy => 'instant', p_city_label => 'Madrid');
    update public.communities set settings = coalesce(settings, '{}'::jsonb)
      || jsonb_build_object('admin_defaults', jsonb_build_object('timezone', 'Europe/Madrid',
        'currency', 'EUR', 'member_created_leagues_enabled', true))
      where id = v;
    set constraints all immediate;
    alter table public.community_members disable trigger community_member_guard;
    foreach m in array p_members loop
      insert into public.community_members(community_id, user_id, role, status, valid_from, activated_at)
        values (v, verify_paf309.uid(m), 'member', 'active', now(), now());
    end loop;
    alter table public.community_members enable trigger community_member_guard;
    set constraints all deferred;
    return v;
  end $f$;

  -- A match p_days after today, 19:00; SQL cannot upload the publication photo. The publisher is
  -- registered by publishing.
  create function verify_paf309.publish(p_owner text, p_community uuid, p_venue text,
    p_days integer, p_extra jsonb default '{}', p_invitees text[] default '{}')
  returns uuid language plpgsql as $f$
  declare v uuid;
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger lock_match_photo_publication;
    set constraints all deferred;
    perform verify_paf309.as_user(p_owner);
    v := public.publish_match_event(gen_random_uuid(), jsonb_build_object(
      'community_id', p_community,
      'date', to_char((now() at time zone 'Europe/Madrid')::date + p_days, 'YYYY-MM-DD'),
      'start_time', '19:00',
      'event_type', 'competitive',
      'visibility', 'community_open',
      'team_assignment_mode', 'POST_MATCH_TEAMS',
      'venue_name', p_venue,
      'maps_url', 'https://www.google.com/maps/search/Madrid',
      'price', '9',
      'currency', 'EUR',
      'duration_minutes', 90) || p_extra,
      array(select verify_paf309.uid(x) from unnest(p_invitees) x));
    set constraints all immediate;
    alter table public.match_events enable trigger lock_match_photo_publication;
    set constraints all deferred;
    return v;
  end $f$;

  -- A direct join or a place request, as the server decides, in the order given.
  create function verify_paf309.join_match(p_match uuid, p_names text[])
  returns void language plpgsql as $f$
  declare m text;
  begin
    foreach m in array p_names loop
      perform verify_paf309.as_user(m);
      perform public.submit_match_registration(p_match);
    end loop;
  end $f$;

  create function verify_paf309.approve(p_owner text, p_match uuid, p_name text)
  returns void language plpgsql as $f$
  declare v uuid;
  begin
    select current_attempt_id into v from public.match_event_registrations
      where match_event_id = p_match and user_id = verify_paf309.uid(p_name);
    perform verify_paf309.as_user(p_owner);
    perform public.decide_match_registration(p_match, v, 'approve');
  end $f$;

  -- A provisional player cannot send a request, and a profile cannot turn provisional: the marker
  -- is written after the request, with its guard off.
  create function verify_paf309.mark_provisional(p_name text, p_match uuid, p_by text,
    p_level numeric)
  returns void language plpgsql as $f$
  begin
    set constraints all immediate;
    alter table public.player_profiles disable trigger player_profile_provenance_guard;
    update public.player_profiles
      set is_provisional = true, rating_input_source = 'creator_estimated',
        estimated_level = p_level, invited_by = verify_paf309.uid(p_by), invited_at = now(),
        source_match_event_id = p_match
      where user_id = verify_paf309.uid(p_name);
    set constraints all immediate;
    alter table public.player_profiles enable trigger player_profile_provenance_guard;
    set constraints all deferred;
  end $f$;

  -- What no RPC can do: move the registration cutoff into the past. The cutoff is then processed
  -- here, as the scheduled job would.
  create function verify_paf309.close(p_match uuid) returns void language plpgsql as $f$
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger match_event_immutable;
    update public.match_events
      set registration_cutoff_at = date_trunc('minute', now()) - interval '1 minute'
      where id = p_match;
    alter table public.match_events enable trigger match_event_immutable;
    set constraints all deferred;
    perform public.process_match_event_registration_cutoff(p_match);
    set constraints all immediate;
    set constraints all deferred;
  end $f$;
end $seed$;
