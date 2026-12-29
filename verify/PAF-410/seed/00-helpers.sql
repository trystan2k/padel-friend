-- Helpers for this issue's seed files. They live in their own schema, unreachable through the API.
do $seed$
begin
  create schema verify_paf410;
  revoke all on schema verify_paf410 from public, anon, authenticated;

  create function verify_paf410.uid(p_name text) returns uuid language sql as $f$
    select id from auth.users where email = 'verify.' || p_name || '@example.com'
  $f$;

  -- The RPCs read the caller from the request claims.
  create function verify_paf410.as_user(p_name text) returns uuid language plpgsql as $f$
  declare v uuid := verify_paf410.uid(p_name);
  begin
    if v is null then raise exception 'missing account %', p_name; end if;
    perform set_config('request.jwt.claims',
      json_build_object('sub', v, 'role', 'authenticated')::text, true);
    return v;
  end $f$;

  create function verify_paf410.onboard(p_name text, p_display text, p_level numeric default 3.5)
  returns void language plpgsql as $f$
  begin
    perform verify_paf410.as_user(p_name);
    perform public.onboard_player_with_availability(p_display, 'EITHER', p_level);
  end $f$;

  -- Memberships are backdated so a match moved into the past is covered by them.
  create function verify_paf410.community(p_owner text, p_name text, p_members text[])
  returns uuid language plpgsql as $f$
  declare v uuid; m text;
  begin
    perform verify_paf410.as_user(p_owner);
    v := public.create_community(p_name => p_name, p_visibility => 'private',
      p_join_policy => 'instant', p_city_label => 'Madrid');
    update public.communities set settings = coalesce(settings, '{}'::jsonb)
      || jsonb_build_object('admin_defaults', jsonb_build_object('timezone', 'Europe/Madrid',
        'currency', 'EUR', 'member_created_leagues_enabled', true))
      where id = v;
    set constraints all immediate;
    alter table public.community_members disable trigger community_member_guard;
    foreach m in array p_members loop
      insert into public.community_members(community_id, user_id, role, status, valid_from, activated_at)
        values (v, verify_paf410.uid(m), 'member', 'active', now(), now());
    end loop;
    update public.community_members
      set valid_from = now() - interval '90 days', activated_at = now() - interval '90 days'
      where community_id = v;
    alter table public.community_members enable trigger community_member_guard;
    set constraints all deferred;
    return v;
  end $f$;

  -- A match p_days after today, 19:00; SQL cannot upload the publication photo. The publisher is
  -- registered by publishing.
  create function verify_paf410.publish(p_owner text, p_community uuid, p_venue text,
    p_days integer, p_extra jsonb default '{}', p_invitees text[] default '{}')
  returns uuid language plpgsql as $f$
  declare v uuid;
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger lock_match_photo_publication;
    set constraints all deferred;
    perform verify_paf410.as_user(p_owner);
    v := public.publish_match_event(gen_random_uuid(), jsonb_build_object(
      'community_id', p_community,
      'date', to_char((now() at time zone 'Europe/Madrid')::date + p_days, 'YYYY-MM-DD'),
      'start_time', '19:00',
      'event_type', 'friendly',
      'visibility', 'community_open',
      'team_assignment_mode', 'POST_MATCH_TEAMS',
      'venue_name', p_venue,
      'maps_url', 'https://www.google.com/maps/search/Madrid',
      'duration_minutes', 90) || p_extra,
      array(select verify_paf410.uid(x) from unnest(p_invitees) x));
    set constraints all immediate;
    alter table public.match_events enable trigger lock_match_photo_publication;
    set constraints all deferred;
    return v;
  end $f$;

  create function verify_paf410.join_match(p_match uuid, p_names text[])
  returns void language plpgsql as $f$
  declare m text;
  begin
    foreach m in array p_names loop
      perform verify_paf410.as_user(m);
      perform public.submit_match_registration(p_match);
    end loop;
  end $f$;

  create function verify_paf410.cancel(p_owner text, p_match uuid)
  returns void language plpgsql as $f$
  declare v_version bigint;
  begin
    select version into v_version from public.match_events where id = p_match;
    perform verify_paf410.as_user(p_owner);
    perform public.cancel_match_event(p_match, 'Court closed', v_version, gen_random_uuid());
  end $f$;

  -- A new start time asks every accepted player to confirm again.
  create function verify_paf410.postpone(p_owner text, p_match uuid)
  returns void language plpgsql as $f$
  declare v_start timestamptz; v_version bigint;
  begin
    select starts_at, version into v_start, v_version from public.match_events where id = p_match;
    perform verify_paf410.as_user(p_owner);
    perform public.edit_match_event(p_match, v_version, jsonb_build_object('starts_at',
      to_char((v_start + interval '1 hour') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      gen_random_uuid());
  end $f$;

  -- A past match with a confirmed result. What no RPC can do: move a match into the past.
  -- p_match has exactly the publisher and three others; the publisher's team is p_team_a.
  create function verify_paf410.played(p_owner text, p_match uuid, p_team_a text[],
    p_team_b text[], p_ago interval) returns void language plpgsql as $f$
  declare v_played timestamptz := date_trunc('minute', now()) - p_ago + interval '1 minute';
    v_local timestamp := v_played at time zone 'Europe/Madrid'; v uuid;
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger match_event_immutable;
    update public.match_events
      set starts_at = date_trunc('minute', now()) - p_ago,
          registration_cutoff_at = date_trunc('minute', now()) - p_ago - interval '1 hour'
      where id = p_match;
    alter table public.match_events enable trigger match_event_immutable;
    set constraints all deferred;

    perform verify_paf410.as_user(p_owner);
    perform public.submit_match_event_result(p_match, 1,
      jsonb_build_object(
        'team_a', (select jsonb_agg(verify_paf410.uid(x)) from unnest(p_team_a) x),
        'team_b', (select jsonb_agg(verify_paf410.uid(x)) from unnest(p_team_b) x)),
      '[{"position":1,"team_a_games":6,"team_b_games":3,"completed":true},
        {"position":2,"team_a_games":6,"team_b_games":4,"completed":true}]'::jsonb,
      jsonb_build_object(
        'local', to_char(v_local, 'YYYY-MM-DD HH24:MI:SS'),
        'offset_seconds', extract(epoch from (v_local - (v_played at time zone 'UTC')))::integer,
        'instant', to_char(v_played at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      'Court 1', gen_random_uuid());
    select id into v from public.match_event_result_proposals where match_event_id = p_match;
    perform verify_paf410.as_user(p_team_b[1]);
    perform public.review_match_event_result(v, 1, 'approve', null, null, gen_random_uuid());
  end $f$;
end $seed$;
