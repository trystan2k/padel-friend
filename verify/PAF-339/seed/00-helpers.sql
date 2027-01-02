-- Helpers for this issue's seed files. They live in their own schema, unreachable through the API.
do $seed$
begin
  create schema verify_paf339;
  revoke all on schema verify_paf339 from public, anon, authenticated;

  create function verify_paf339.uid(p_name text) returns uuid language sql as $f$
    select id from auth.users where email = 'verify.' || p_name || '@example.com'
  $f$;

  -- The RPCs read the caller from the request claims.
  create function verify_paf339.as_user(p_name text) returns uuid language plpgsql as $f$
  declare v uuid := verify_paf339.uid(p_name);
  begin
    if v is null then raise exception 'missing account %', p_name; end if;
    perform set_config('request.jwt.claims',
      json_build_object('sub', v, 'role', 'authenticated')::text, true);
    return v;
  end $f$;

  create function verify_paf339.onboard(p_name text, p_display text, p_level numeric)
  returns void language plpgsql as $f$
  begin
    perform verify_paf339.as_user(p_name);
    perform public.onboard_player_with_availability(p_display, 'EITHER', p_level);
  end $f$;

  -- Through the app's RPCs only: everybody joins or asks while the community is public, and the
  -- owner then gives it its final visibility and policy.
  create function verify_paf339.community(p_owner text, p_name text,
    p_members text[] default '{}', p_visibility text default 'private',
    p_policy text default 'instant', p_requests text[] default '{}',
    p_city text default 'Madrid', p_description text default null)
  returns uuid language plpgsql as $f$
  declare v uuid; m text;
  begin
    perform verify_paf339.as_user(p_owner);
    v := public.create_community(p_name => p_name, p_visibility => 'public',
      p_join_policy => 'instant', p_description => p_description, p_city_label => p_city);
    foreach m in array p_members loop
      perform verify_paf339.as_user(m);
      perform public.join_public_community(v);
    end loop;
    if cardinality(p_requests) > 0 then
      perform verify_paf339.as_user(p_owner);
      perform public.update_community_settings(v, '{"join_policy":"admin_approval"}');
      foreach m in array p_requests loop
        perform verify_paf339.as_user(m);
        perform public.join_public_community(v);
      end loop;
    end if;
    perform verify_paf339.as_user(p_owner);
    perform public.update_community_settings(v,
      jsonb_build_object('visibility', p_visibility, 'join_policy', p_policy));
    return v;
  end $f$;

  create function verify_paf339.invite(p_owner text, p_community uuid, p_player text)
  returns uuid language plpgsql as $f$
  begin
    perform verify_paf339.as_user(p_owner);
    return (select invitation_id
      from public.issue_community_invitation(p_community, verify_paf339.uid(p_player)));
  end $f$;

  create function verify_paf339.leave(p_player text, p_community uuid)
  returns void language plpgsql as $f$
  begin
    perform verify_paf339.as_user(p_player);
    perform public.leave_community(p_community);
  end $f$;

  -- Results need members who already belonged when the match was played.
  create function verify_paf339.backdate_members(p_community uuid) returns void language plpgsql as $f$
  begin
    set constraints all immediate;
    alter table public.community_members disable trigger community_member_guard;
    update public.community_members
      set valid_from = now() - interval '60 days', activated_at = now() - interval '60 days'
      where community_id = p_community and valid_until is null;
    alter table public.community_members enable trigger community_member_guard;
    set constraints all deferred;
  end $f$;

  create function verify_paf339.today() returns date language sql as $f$
    select (now() at time zone 'Europe/Madrid')::date
  $f$;

  -- Created through the app, then moved p_ago days back: no RPC makes a league that started earlier.
  create function verify_paf339.league(p_owner text, p_community uuid, p_name text, p_ago integer)
  returns uuid language plpgsql as $f$
  declare v uuid;
  begin
    perform verify_paf339.as_user(p_owner);
    v := (public.create_league(gen_random_uuid(), p_community, p_name, 'fixed_date',
      verify_paf339.today(), null, verify_paf339.today() + 80, 1) ->> 'id')::uuid;
    update public.leagues
      set start_at = start_at - make_interval(days => p_ago),
        activated_at = activated_at - make_interval(days => p_ago)
      where id = v;
    return v;
  end $f$;

  -- A match in p_days days published by the first player, the others registered. Ranked with a
  -- league, friendly without. SQL cannot upload the publication photo.
  create function verify_paf339.publish(p_players text[], p_community uuid, p_venue text,
    p_days integer, p_league uuid default null)
  returns uuid language plpgsql as $f$
  declare v uuid; m text;
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger lock_match_photo_publication;
    set constraints all deferred;
    perform verify_paf339.as_user(p_players[1]);
    v := public.publish_match_event(gen_random_uuid(), jsonb_build_object(
      'community_id', p_community,
      'date', to_char(verify_paf339.today() + p_days, 'YYYY-MM-DD'),
      'start_time', '19:00',
      'visibility', 'community_open',
      'team_assignment_mode', 'POST_MATCH_TEAMS',
      'venue_name', p_venue,
      'maps_url', 'https://www.google.com/maps/search/Madrid',
      'price', '9',
      'currency', 'EUR',
      'duration_minutes', 90) || case when p_league is null
        then jsonb_build_object('event_type', 'friendly')
        else jsonb_build_object('event_type', 'competitive', 'competition', 'ranked',
          'league_id', p_league) end, '{}');
    set constraints all immediate;
    alter table public.match_events enable trigger lock_match_photo_publication;
    set constraints all deferred;
    foreach m in array p_players[2:] loop
      perform verify_paf339.as_user(m);
      perform public.submit_match_registration(v);
    end loop;
    return v;
  end $f$;

  -- A ranked match of p_players played p_ago days ago and won by the first pair: sent by the first
  -- player, approved by the third.
  create function verify_paf339.result(p_players text[], p_community uuid, p_league uuid,
    p_venue text, p_ago integer)
  returns void language plpgsql as $f$
  declare v uuid; v_start timestamptz; v_played timestamptz; v_local timestamp; v_proposal uuid;
  begin
    v := verify_paf339.publish(p_players, p_community, p_venue, 1, p_league);
    v_start := date_trunc('minute', now()) - make_interval(days => p_ago);
    -- What no RPC can do: move the match into the past.
    set constraints all immediate;
    alter table public.match_events disable trigger match_event_immutable;
    alter table public.match_events disable trigger match_event_league_binding;
    update public.match_events
      set starts_at = v_start, registration_cutoff_at = v_start - interval '1 hour'
      where id = v;
    alter table public.match_events enable trigger match_event_league_binding;
    alter table public.match_events enable trigger match_event_immutable;
    set constraints all deferred;
    v_played := date_trunc('second', v_start + interval '2 hours');
    v_local := v_played at time zone 'Europe/Madrid';
    perform verify_paf339.as_user(p_players[1]);
    perform public.submit_match_event_result(v, 1,
      jsonb_build_object(
        'team_a', jsonb_build_array(verify_paf339.uid(p_players[1]), verify_paf339.uid(p_players[2])),
        'team_b', jsonb_build_array(verify_paf339.uid(p_players[3]), verify_paf339.uid(p_players[4]))),
      '[{"position":1,"team_a_games":6,"team_b_games":4,"completed":true},
        {"position":2,"team_a_games":6,"team_b_games":3,"completed":true}]'::jsonb,
      jsonb_build_object(
        'local', to_char(v_local, 'YYYY-MM-DD HH24:MI:SS'),
        'offset_seconds', extract(epoch from v_local - (v_played at time zone 'UTC'))::integer,
        'instant', to_char(v_played at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      'Court 1', gen_random_uuid());
    select id into v_proposal from public.match_event_result_proposals
      where match_event_id = v and group_number = 1;
    perform verify_paf339.as_user(p_players[3]);
    perform public.review_match_event_result(v_proposal, 1, 'approve', null, null, gen_random_uuid());
  end $f$;
end $seed$;
