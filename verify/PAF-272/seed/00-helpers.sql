-- Helpers for this issue's seed files. They live in their own schema, unreachable through the API.
do $seed$
begin
  create schema verify_paf272;
  revoke all on schema verify_paf272 from public, anon, authenticated;

  create function verify_paf272.uid(p_name text) returns uuid language sql as $f$
    select id from auth.users where email = 'verify.' || p_name || '@example.com'
  $f$;

  -- The RPCs read the caller from the request claims.
  create function verify_paf272.as_user(p_name text) returns uuid language plpgsql as $f$
  declare v uuid := verify_paf272.uid(p_name);
  begin
    if v is null then raise exception 'missing account %', p_name; end if;
    perform set_config('request.jwt.claims',
      json_build_object('sub', v, 'role', 'authenticated')::text, true);
    return v;
  end $f$;

  create function verify_paf272.onboard(p_name text, p_display text, p_level numeric)
  returns void language plpgsql as $f$
  begin
    perform verify_paf272.as_user(p_name);
    perform public.onboard_player_with_availability(p_display, 'EITHER', p_level);
  end $f$;

  -- Memberships are backdated so a match moved into the past is covered by them.
  create function verify_paf272.community(p_owner text, p_name text, p_members text[])
  returns uuid language plpgsql as $f$
  declare v uuid; m text;
  begin
    perform verify_paf272.as_user(p_owner);
    v := public.create_community(p_name => p_name, p_visibility => 'public',
      p_join_policy => 'instant', p_city_label => 'Madrid');
    foreach m in array p_members loop
      perform verify_paf272.as_user(m);
      perform public.join_public_community(v);
    end loop;
    set constraints all immediate;
    alter table public.community_members disable trigger community_member_guard;
    update public.community_members
      set valid_from = now() - interval '30 days', activated_at = now() - interval '30 days'
      where community_id = v;
    alter table public.community_members enable trigger community_member_guard;
    set constraints all deferred;
    return v;
  end $f$;

  -- A match in p_days days at 19:00 community time; SQL cannot upload the publication photo.
  create function verify_paf272.publish(p_owner text, p_community uuid, p_venue text,
    p_days integer, p_extra jsonb default '{}') returns uuid language plpgsql as $f$
  declare v uuid;
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger lock_match_photo_publication;
    set constraints all deferred;
    perform verify_paf272.as_user(p_owner);
    v := public.publish_match_event(coalesce((p_extra->>'id')::uuid, gen_random_uuid()), jsonb_build_object(
      'community_id', p_community,
      'date', to_char(current_date + p_days, 'YYYY-MM-DD'),
      'start_time', '19:00',
      'event_type', 'friendly',
      'visibility', 'community_open',
      'team_assignment_mode', 'PREDEFINED_TEAMS',
      'venue_name', p_venue,
      'maps_url', 'https://www.google.com/maps/search/Madrid',
      'duration_minutes', 90) || (p_extra - 'id'), '{}');
    set constraints all immediate;
    alter table public.match_events enable trigger lock_match_photo_publication;
    set constraints all deferred;
    return v;
  end $f$;

  create function verify_paf272.join_match(p_match uuid, p_names text[])
  returns void language plpgsql as $f$
  declare m text;
  begin
    foreach m in array p_names loop
      perform verify_paf272.as_user(m);
      perform public.submit_match_registration(p_match);
    end loop;
  end $f$;

  create function verify_paf272.set_pairs(p_owner text, p_match uuid, p_a text[], p_b text[])
  returns void language plpgsql as $f$
  declare v_a uuid[]; v_b uuid[];
  begin
    select array_agg(current_attempt_id) into v_a from public.match_event_registrations
      where match_event_id = p_match and user_id in (select verify_paf272.uid(x) from unnest(p_a) x);
    select array_agg(current_attempt_id) into v_b from public.match_event_registrations
      where match_event_id = p_match and user_id in (select verify_paf272.uid(x) from unnest(p_b) x);
    perform verify_paf272.as_user(p_owner);
    perform public.set_match_event_planned_pairs(p_match, 1, gen_random_uuid(), v_a, v_b);
  end $f$;

  -- What no RPC can do: move a published match into the past.
  create function verify_paf272.move_to_past(p_match uuid, p_ago interval)
  returns void language plpgsql as $f$
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger match_event_immutable;
    update public.match_events
      set starts_at = date_trunc('minute', now()) - p_ago,
          registration_cutoff_at = date_trunc('minute', now()) - p_ago - interval '1 hour'
      where id = p_match;
    alter table public.match_events enable trigger match_event_immutable;
    set constraints all deferred;
  end $f$;

  -- A past competitive match with a submitted result; approved by p_reviewer unless null.
  create function verify_paf272.played(p_owner text, p_community uuid, p_venue text,
    p_team_a text[], p_team_b text[], p_ago interval, p_reviewer text, p_sets jsonb)
  returns uuid language plpgsql as $f$
  declare v uuid; v_played timestamptz; v_local timestamp; v_proposal uuid;
  begin
    v := verify_paf272.publish(p_owner, p_community, p_venue, 3,
      '{"event_type":"competitive","team_assignment_mode":"POST_MATCH_TEAMS"}');
    perform verify_paf272.join_match(v, array(
      select x from unnest(p_team_a || p_team_b) x where x <> p_owner));
    perform verify_paf272.move_to_past(v, p_ago);
    v_played := date_trunc('minute', now()) - p_ago + interval '1 minute';
    v_local := v_played at time zone 'Europe/Madrid';
    perform verify_paf272.as_user(p_owner);
    perform public.submit_match_event_result(v, 1,
      jsonb_build_object(
        'team_a', (select jsonb_agg(verify_paf272.uid(x)) from unnest(p_team_a) x),
        'team_b', (select jsonb_agg(verify_paf272.uid(x)) from unnest(p_team_b) x)),
      p_sets,
      jsonb_build_object(
        'local', to_char(v_local, 'YYYY-MM-DD HH24:MI:SS'),
        'offset_seconds', extract(epoch from (v_local - (v_played at time zone 'UTC')))::integer,
        'instant', to_char(v_played at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      'Court 1', gen_random_uuid());
    if p_reviewer is not null then
      select id into v_proposal from public.match_event_result_proposals where match_event_id = v;
      perform verify_paf272.as_user(p_reviewer);
      perform public.review_match_event_result(v_proposal, 1, 'approve', null, null,
        gen_random_uuid());
    end if;
    return v;
  end $f$;
end $seed$;
