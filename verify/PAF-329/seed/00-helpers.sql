-- Helpers for this issue's seed files. They live in their own schema, unreachable through the API.
do $seed$
begin
  create schema verify_paf329;
  revoke all on schema verify_paf329 from public, anon, authenticated;

  create function verify_paf329.uid(p_name text) returns uuid language sql as $f$
    select id from auth.users where email = 'verify.' || p_name || '@example.com'
  $f$;

  -- The RPCs read the caller from the request claims.
  create function verify_paf329.as_user(p_name text) returns uuid language plpgsql as $f$
  declare v uuid := verify_paf329.uid(p_name);
  begin
    if v is null then raise exception 'missing account %', p_name; end if;
    perform set_config('request.jwt.claims',
      json_build_object('sub', v, 'role', 'authenticated')::text, true);
    return v;
  end $f$;

  create function verify_paf329.onboard(p_name text, p_display text, p_level numeric)
  returns void language plpgsql as $f$
  begin
    perform verify_paf329.as_user(p_name);
    perform public.onboard_player_with_availability(p_display, 'EITHER', p_level);
  end $f$;

  -- Members of a public community join through the app; a private one has no join RPC short of the
  -- invitation flow, so its rows are written directly.
  create function verify_paf329.community(p_owner text, p_name text, p_members text[],
    p_visibility text default 'public', p_member_leagues boolean default true)
  returns uuid language plpgsql as $f$
  declare v uuid; m text;
  begin
    perform verify_paf329.as_user(p_owner);
    v := public.create_community(p_name => p_name,
      p_visibility => p_visibility::public.community_visibility,
      p_join_policy => 'instant', p_city_label => 'Madrid');
    perform public.update_community_admin_defaults(v,
      (select public.get_effective_community_admin_defaults(settings) from public.communities where id = v)
        || jsonb_build_object('timezone', 'Europe/Madrid',
          'member_created_leagues_enabled', p_member_leagues));
    if p_visibility = 'public' then
      foreach m in array p_members loop
        perform verify_paf329.as_user(m);
        perform public.join_public_community(v);
      end loop;
    else
      set constraints all immediate;
      alter table public.community_members disable trigger community_member_guard;
      foreach m in array p_members loop
        insert into public.community_members(community_id, user_id, role, status, valid_from, activated_at)
          values (v, verify_paf329.uid(m), 'member', 'active', now(), now());
      end loop;
      alter table public.community_members enable trigger community_member_guard;
      set constraints all deferred;
    end if;
    return v;
  end $f$;

  -- Results need members who already belonged when the match was played.
  create function verify_paf329.backdate_members(p_community uuid) returns void language plpgsql as $f$
  begin
    set constraints all immediate;
    alter table public.community_members disable trigger community_member_guard;
    update public.community_members
      set valid_from = now() - interval '60 days', activated_at = now() - interval '60 days'
      where community_id = p_community and valid_until is null;
    alter table public.community_members enable trigger community_member_guard;
    set constraints all deferred;
  end $f$;

  create function verify_paf329.today() returns date language sql as $f$
    select (now() at time zone 'Europe/Madrid')::date
  $f$;

  -- Created through the app (start today + p_start), ending today + p_end (null: ended by hand).
  create function verify_paf329.league(p_owner text, p_community uuid, p_name text,
    p_end integer default 80, p_start integer default 0, p_minimum integer default 1,
    p_description text default null)
  returns uuid language plpgsql as $f$
  declare v jsonb;
  begin
    perform verify_paf329.as_user(p_owner);
    v := public.create_league(gen_random_uuid(), p_community, p_name,
      case when p_end is null then 'manual' else 'fixed_date' end,
      verify_paf329.today() + p_start, p_description,
      verify_paf329.today() + p_end, p_minimum);
    return (v ->> 'id')::uuid;
  end $f$;

  -- What no RPC can do: a league that started p_days ago.
  create function verify_paf329.backdate_league(p_league uuid, p_days integer)
  returns void language plpgsql as $f$
  begin
    update public.leagues
      set start_at = start_at - make_interval(days => p_days),
        activated_at = activated_at - make_interval(days => p_days)
      where id = p_league;
  end $f$;

  -- A ranked match published for tomorrow by the first player, the others registered.
  -- SQL cannot upload the publication photo.
  create function verify_paf329.publish(p_players text[], p_community uuid, p_league uuid,
    p_venue text, p_days integer default 1, p_teams text default 'POST_MATCH_TEAMS')
  returns uuid language plpgsql as $f$
  declare v uuid; m text;
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger lock_match_photo_publication;
    set constraints all deferred;
    perform verify_paf329.as_user(p_players[1]);
    v := public.publish_match_event(gen_random_uuid(), jsonb_build_object(
      'community_id', p_community,
      'date', to_char(verify_paf329.today() + p_days, 'YYYY-MM-DD'),
      'start_time', '19:00',
      'event_type', 'competitive',
      'competition', 'ranked',
      'league_id', p_league,
      'visibility', 'community_open',
      'team_assignment_mode', p_teams,
      'venue_name', p_venue,
      'maps_url', 'https://www.google.com/maps/search/Madrid',
      'price', '9',
      'currency', 'EUR',
      'duration_minutes', 90), '{}');
    set constraints all immediate;
    alter table public.match_events enable trigger lock_match_photo_publication;
    set constraints all deferred;
    foreach m in array p_players[2:] loop
      perform verify_paf329.as_user(m);
      perform public.submit_match_registration(v);
    end loop;
    return v;
  end $f$;

  -- A match of p_players (first pair p_players[1:2]) played p_ago days ago, its result sent by the
  -- first player. With p_confirm, one player of the other pair approves it.
  create function verify_paf329.result(p_players text[], p_community uuid, p_league uuid,
    p_venue text, p_ago integer, p_confirm boolean default true, p_winner integer default 1)
  returns uuid language plpgsql as $f$
  declare v uuid; v_start timestamptz; v_played timestamptz; v_local timestamp; v_proposal uuid;
    v_sets jsonb;
  begin
    v := verify_paf329.publish(p_players, p_community, p_league, p_venue);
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
    v_sets := jsonb_build_array(
      jsonb_build_object('position', 1, 'team_a_games', case p_winner when 1 then 6 else 4 end,
        'team_b_games', case p_winner when 1 then 4 else 6 end, 'completed', true),
      jsonb_build_object('position', 2, 'team_a_games', case p_winner when 1 then 6 else 3 end,
        'team_b_games', case p_winner when 1 then 3 else 6 end, 'completed', true));
    perform verify_paf329.as_user(p_players[1]);
    perform public.submit_match_event_result(v, 1,
      jsonb_build_object(
        'team_a', jsonb_build_array(verify_paf329.uid(p_players[1]), verify_paf329.uid(p_players[2])),
        'team_b', jsonb_build_array(verify_paf329.uid(p_players[3]), verify_paf329.uid(p_players[4]))),
      v_sets,
      jsonb_build_object(
        'local', to_char(v_local, 'YYYY-MM-DD HH24:MI:SS'),
        'offset_seconds', extract(epoch from v_local - (v_played at time zone 'UTC'))::integer,
        'instant', to_char(v_played at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      'Court 1', gen_random_uuid());
    if p_confirm then
      select id into v_proposal from public.match_event_result_proposals
        where match_event_id = v and group_number = 1;
      perform verify_paf329.as_user(p_players[3]);
      perform public.review_match_event_result(v_proposal, 1, 'approve', null, null, gen_random_uuid());
    end if;
    return v;
  end $f$;

  -- A future ranked match with its pairs set: the first two against the last two.
  create function verify_paf329.next_match(p_players text[], p_community uuid, p_league uuid,
    p_venue text, p_days integer)
  returns void language plpgsql as $f$
  declare v uuid; v_attempts uuid[] := '{}'; m text; v_attempt uuid;
  begin
    v := verify_paf329.publish(p_players, p_community, p_league, p_venue, p_days, 'PREDEFINED_TEAMS');
    foreach m in array p_players loop
      select current_attempt_id into v_attempt from public.match_event_registrations
        where match_event_id = v and user_id = verify_paf329.uid(m);
      v_attempts := v_attempts || v_attempt;
    end loop;
    perform verify_paf329.as_user(p_players[1]);
    perform public.set_match_event_planned_pairs(v, 1, gen_random_uuid(), v_attempts[1:2], v_attempts[3:4]);
  end $f$;

  create function verify_paf329.close(p_owner text, p_league uuid) returns void language plpgsql as $f$
  begin
    perform verify_paf329.as_user(p_owner);
    perform public.close_league(p_league,
      (select version from public.leagues where id = p_league));
  end $f$;
end $seed$;
