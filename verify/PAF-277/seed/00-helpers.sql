-- Helpers for this issue's seed files. They live in their own schema, unreachable through the API.
do $seed$
begin
  create schema verify_paf277;
  revoke all on schema verify_paf277 from public, anon, authenticated;

  create function verify_paf277.uid(p_name text) returns uuid language sql as $f$
    select id from auth.users where email = 'verify.' || p_name || '@example.com'
  $f$;

  -- The RPCs read the caller from the request claims.
  create function verify_paf277.as_user(p_name text) returns uuid language plpgsql as $f$
  declare v uuid := verify_paf277.uid(p_name);
  begin
    if v is null then raise exception 'missing account %', p_name; end if;
    perform set_config('request.jwt.claims',
      json_build_object('sub', v, 'role', 'authenticated')::text, true);
    return v;
  end $f$;

  create function verify_paf277.onboard(p_name text, p_display text, p_level numeric)
  returns void language plpgsql as $f$
  begin
    perform verify_paf277.as_user(p_name);
    perform public.onboard_player_with_availability(p_display, 'EITHER', p_level);
  end $f$;

  -- Memberships are backdated so a match moved into the past is covered by them.
  create function verify_paf277.community(p_owner text, p_name text, p_members text[],
    p_visibility public.community_visibility default 'public')
  returns uuid language plpgsql as $f$
  declare v uuid; m text;
  begin
    perform verify_paf277.as_user(p_owner);
    v := public.create_community(p_name => p_name, p_visibility => p_visibility,
      p_join_policy => 'instant', p_city_label => 'Madrid');
    foreach m in array p_members loop
      perform verify_paf277.as_user(m);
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
  create function verify_paf277.publish(p_owner text, p_community uuid, p_venue text,
    p_days integer, p_extra jsonb default '{}') returns uuid language plpgsql as $f$
  declare v uuid;
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger lock_match_photo_publication;
    set constraints all deferred;
    perform verify_paf277.as_user(p_owner);
    v := public.publish_match_event(coalesce((p_extra->>'id')::uuid, gen_random_uuid()), jsonb_build_object(
      'community_id', p_community,
      'date', to_char(current_date + p_days, 'YYYY-MM-DD'),
      'start_time', '19:00',
      'event_type', 'friendly',
      'visibility', 'community_open',
      'team_assignment_mode', 'POST_MATCH_TEAMS',
      'venue_name', p_venue,
      'maps_url', 'https://www.google.com/maps/search/Madrid',
      'duration_minutes', 90) || (p_extra - 'id'), '{}');
    set constraints all immediate;
    alter table public.match_events enable trigger lock_match_photo_publication;
    set constraints all deferred;
    return v;
  end $f$;

  create function verify_paf277.join_match(p_match uuid, p_names text[])
  returns void language plpgsql as $f$
  declare m text;
  begin
    foreach m in array p_names loop
      perform verify_paf277.as_user(m);
      perform public.submit_match_registration(p_match);
    end loop;
  end $f$;

  -- What no RPC can do: move a published match into the past.
  create function verify_paf277.move_to_past(p_match uuid, p_ago interval)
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

  -- The time a result was played, one minute after its match started.
  create function verify_paf277.played_local(p_ago interval) returns jsonb language sql as $f$
    select jsonb_build_object(
      'local', to_char(q.instant at time zone 'Europe/Madrid', 'YYYY-MM-DD HH24:MI:SS'),
      'offset_seconds', extract(epoch from
        ((q.instant at time zone 'Europe/Madrid') - (q.instant at time zone 'UTC')))::integer,
      'instant', to_char(q.instant at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
    from (select date_trunc('minute', now()) - p_ago + interval '1 minute' as instant) q
  $f$;

  create function verify_paf277.teams(p_team_a text[], p_team_b text[]) returns jsonb
  language sql as $f$
    select jsonb_build_object(
      'team_a', (select jsonb_agg(verify_paf277.uid(x)) from unnest(p_team_a) x),
      'team_b', (select jsonb_agg(verify_paf277.uid(x)) from unnest(p_team_b) x))
  $f$;

  -- Sets as '6-4,3-6,2-1*'; a star marks an unfinished set.
  create function verify_paf277.sets(p_score text) returns jsonb language sql as $f$
    select jsonb_agg(jsonb_build_object(
      'position', s.i,
      'team_a_games', split_part(rtrim(s.v, '*'), '-', 1)::integer,
      'team_b_games', split_part(rtrim(s.v, '*'), '-', 2)::integer,
      'completed', right(s.v, 1) <> '*') order by s.i)
    from unnest(string_to_array(p_score, ',')) with ordinality as s(v, i)
  $f$;

  -- A match that already happened, with a submitted result that each reviewer approves. With
  -- p_owner_plays false the creator leaves before the four players join, and only records it.
  create function verify_paf277.played(p_owner text, p_community uuid, p_venue text,
    p_team_a text[], p_team_b text[], p_ago interval, p_reviewers text[], p_score text,
    p_type text default 'competitive', p_id uuid default gen_random_uuid(),
    p_owner_plays boolean default true)
  returns uuid language plpgsql as $f$
  declare v uuid; v_proposal uuid; v_attempt uuid; r text;
  begin
    v := verify_paf277.publish(p_owner, p_community, p_venue, 3,
      jsonb_build_object('id', p_id, 'event_type', p_type));
    if not p_owner_plays then
      select current_attempt_id into v_attempt from public.match_event_registrations
        where match_event_id = v and user_id = verify_paf277.uid(p_owner);
      perform verify_paf277.as_user(p_owner);
      perform public.withdraw_match_registration(v, v_attempt, gen_random_uuid());
    end if;
    perform verify_paf277.join_match(v, array(
      select x from unnest(p_team_a || p_team_b) x where x <> p_owner));
    perform verify_paf277.move_to_past(v, p_ago);
    perform verify_paf277.as_user(p_owner);
    perform public.submit_match_event_result(v, 1,
      verify_paf277.teams(p_team_a, p_team_b), verify_paf277.sets(p_score),
      verify_paf277.played_local(p_ago), 'Court 1', gen_random_uuid());
    select id into v_proposal from public.match_event_result_proposals where match_event_id = v;
    foreach r in array p_reviewers loop
      perform verify_paf277.as_user(r);
      perform public.review_match_event_result(v_proposal, 1, 'approve', null, null,
        gen_random_uuid());
    end loop;
    return v;
  end $f$;
end $seed$;
