-- Helpers for this issue's seed files. They live in their own schema, unreachable through the API.
do $seed$
begin
  create schema verify_paf284;
  revoke all on schema verify_paf284 from public, anon, authenticated;

  create function verify_paf284.uid(p_name text) returns uuid language sql as $f$
    select id from auth.users where email = 'verify.' || p_name || '@example.com'
  $f$;

  -- The RPCs read the caller from the request claims.
  create function verify_paf284.as_user(p_name text) returns uuid language plpgsql as $f$
  declare v uuid := verify_paf284.uid(p_name);
  begin
    if v is null then raise exception 'missing account %', p_name; end if;
    perform set_config('request.jwt.claims',
      json_build_object('sub', v, 'role', 'authenticated')::text, true);
    return v;
  end $f$;

  create function verify_paf284.onboard(p_name text, p_display text, p_level numeric default 3.5)
  returns void language plpgsql as $f$
  begin
    perform verify_paf284.as_user(p_name);
    perform public.onboard_player_with_availability(p_display, 'EITHER', p_level);
  end $f$;

  -- A zone where "today, three hours from now" is still today, so no run hour breaks it.
  create function verify_paf284.zone() returns text language sql as $f$
    select z.name
    from unnest(array['Europe/Madrid', 'Atlantic/Azores', 'America/Sao_Paulo',
      'America/New_York', 'America/Los_Angeles', 'Pacific/Honolulu', 'Asia/Tokyo',
      'Asia/Kolkata']) with ordinality as z(name, i)
    where extract(hour from now() at time zone z.name) < 19
    order by z.i limit 1
  $f$;

  -- Memberships are backdated so a match moved into the past is covered by them.
  create function verify_paf284.community(p_owner text, p_name text, p_members text[],
    p_visibility public.community_visibility default 'private',
    p_zone text default 'Europe/Madrid')
  returns uuid language plpgsql as $f$
  declare v uuid; m text;
  begin
    perform verify_paf284.as_user(p_owner);
    v := public.create_community(p_name => p_name, p_visibility => p_visibility,
      p_join_policy => 'instant', p_city_label => 'Madrid');
    update public.communities set settings = coalesce(settings, '{}'::jsonb)
      || jsonb_build_object('admin_defaults', jsonb_build_object('timezone', p_zone,
        'currency', 'EUR', 'member_created_leagues_enabled', true))
      where id = v;
    set constraints all immediate;
    alter table public.community_members disable trigger community_member_guard;
    foreach m in array p_members loop
      insert into public.community_members(community_id, user_id, role, status, valid_from, activated_at)
        values (v, verify_paf284.uid(m), 'member', 'active', now(), now());
    end loop;
    update public.community_members
      set valid_from = now() - interval '90 days', activated_at = now() - interval '90 days'
      where community_id = v;
    alter table public.community_members enable trigger community_member_guard;
    set constraints all deferred;
    return v;
  end $f$;

  -- A match p_days after today in the community zone; SQL cannot upload the publication photo.
  create function verify_paf284.publish(p_owner text, p_community uuid, p_venue text,
    p_days integer, p_extra jsonb default '{}', p_invitees text[] default '{}')
  returns uuid language plpgsql as $f$
  declare v uuid; v_zone text;
  begin
    select public.get_effective_community_admin_defaults(c.settings)->>'timezone' into v_zone
      from public.communities c where c.id = p_community;
    set constraints all immediate;
    alter table public.match_events disable trigger lock_match_photo_publication;
    set constraints all deferred;
    perform verify_paf284.as_user(p_owner);
    v := public.publish_match_event(gen_random_uuid(), jsonb_build_object(
      'community_id', p_community,
      'date', to_char((now() at time zone v_zone)::date + p_days, 'YYYY-MM-DD'),
      'start_time', case when p_days = 0
        then to_char(date_trunc('hour', now() at time zone v_zone) + interval '3 hours', 'HH24:MI')
        else '19:00' end,
      'event_type', 'friendly',
      'visibility', 'community_open',
      'team_assignment_mode', 'POST_MATCH_TEAMS',
      'venue_name', p_venue,
      'maps_url', 'https://www.google.com/maps/search/Madrid',
      'duration_minutes', 90) || p_extra,
      array(select verify_paf284.uid(x) from unnest(p_invitees) x));
    set constraints all immediate;
    alter table public.match_events enable trigger lock_match_photo_publication;
    set constraints all deferred;
    return v;
  end $f$;

  create function verify_paf284.join_match(p_match uuid, p_names text[])
  returns void language plpgsql as $f$
  declare m text;
  begin
    foreach m in array p_names loop
      perform verify_paf284.as_user(m);
      perform public.submit_match_registration(p_match);
    end loop;
  end $f$;

  create function verify_paf284.leave_roster(p_match uuid, p_name text)
  returns void language plpgsql as $f$
  declare v_attempt uuid;
  begin
    select current_attempt_id into v_attempt from public.match_event_registrations
      where match_event_id = p_match and user_id = verify_paf284.uid(p_name);
    perform verify_paf284.as_user(p_name);
    perform public.withdraw_match_registration(p_match, v_attempt, gen_random_uuid());
  end $f$;

  create function verify_paf284.cancel(p_owner text, p_match uuid)
  returns void language plpgsql as $f$
  declare v_version bigint;
  begin
    select version into v_version from public.match_events where id = p_match;
    perform verify_paf284.as_user(p_owner);
    perform public.cancel_match_event(p_match, 'Court closed', v_version, gen_random_uuid());
  end $f$;

  -- What no RPC can do: move a published match into the past.
  create function verify_paf284.move_to_past(p_match uuid, p_ago interval)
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

  -- A result for a past match, played one minute after its start. Returns the proposal.
  -- Sets as '6-4,3-6,2-1*', team A first; a star marks an unfinished set.
  create function verify_paf284.submit(p_owner text, p_match uuid, p_team_a text[],
    p_team_b text[], p_ago interval, p_score text) returns uuid language plpgsql as $f$
  declare v_played timestamptz := date_trunc('minute', now()) - p_ago + interval '1 minute';
    v_local timestamp := v_played at time zone 'Europe/Madrid'; v uuid;
  begin
    perform verify_paf284.as_user(p_owner);
    perform public.submit_match_event_result(p_match, 1,
      jsonb_build_object(
        'team_a', (select jsonb_agg(verify_paf284.uid(x)) from unnest(p_team_a) x),
        'team_b', (select jsonb_agg(verify_paf284.uid(x)) from unnest(p_team_b) x)),
      (select jsonb_agg(jsonb_build_object(
          'position', s.i,
          'team_a_games', split_part(rtrim(s.v, '*'), '-', 1)::integer,
          'team_b_games', split_part(rtrim(s.v, '*'), '-', 2)::integer,
          'completed', right(s.v, 1) <> '*') order by s.i)
        from unnest(string_to_array(p_score, ',')) with ordinality as s(v, i)),
      jsonb_build_object(
        'local', to_char(v_local, 'YYYY-MM-DD HH24:MI:SS'),
        'offset_seconds', extract(epoch from (v_local - (v_played at time zone 'UTC')))::integer,
        'instant', to_char(v_played at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      'Court 1', gen_random_uuid());
    select id into v from public.match_event_result_proposals where match_event_id = p_match;
    return v;
  end $f$;

  create function verify_paf284.review(p_name text, p_proposal uuid, p_decision text,
    p_reason text default null) returns void language plpgsql as $f$
  begin
    perform verify_paf284.as_user(p_name);
    perform public.review_match_event_result(p_proposal, 1, p_decision, p_reason, null,
      gen_random_uuid());
  end $f$;

  -- A League that has run for a while: the RPC refuses a start date in the past.
  create function verify_paf284.league(p_owner text, p_community uuid, p_name text)
  returns uuid language plpgsql as $f$
  declare v uuid; v_zone text;
  begin
    select public.get_effective_community_admin_defaults(c.settings)->>'timezone' into v_zone
      from public.communities c where c.id = p_community;
    perform verify_paf284.as_user(p_owner);
    perform public.create_league(gen_random_uuid(), p_community, p_name, 'manual',
      (now() at time zone v_zone)::date);
    select id into v from public.leagues where community_id = p_community and name = p_name;
    set constraints all immediate;
    alter table public.leagues disable trigger user;
    update public.leagues set start_at = start_at - interval '60 days' where id = v;
    alter table public.leagues enable trigger user;
    set constraints all deferred;
    return v;
  end $f$;
end $seed$;
