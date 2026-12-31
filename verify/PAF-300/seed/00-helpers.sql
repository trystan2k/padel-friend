-- Helpers for this issue's seed files. They live in their own schema, unreachable through the API.
do $seed$
begin
  create schema verify_paf300;
  revoke all on schema verify_paf300 from public, anon, authenticated;

  create function verify_paf300.uid(p_name text) returns uuid language sql as $f$
    select id from auth.users where email = 'verify.' || p_name || '@example.com'
  $f$;

  -- The RPCs read the caller from the request claims.
  create function verify_paf300.as_user(p_name text) returns uuid language plpgsql as $f$
  declare v uuid := verify_paf300.uid(p_name);
  begin
    if v is null then raise exception 'missing account %', p_name; end if;
    perform set_config('request.jwt.claims',
      json_build_object('sub', v, 'role', 'authenticated')::text, true);
    return v;
  end $f$;

  create function verify_paf300.onboard(p_name text, p_display text, p_level numeric default 3.5)
  returns void language plpgsql as $f$
  begin
    perform verify_paf300.as_user(p_name);
    perform public.onboard_player_with_availability(p_display, 'EITHER', p_level);
  end $f$;

  -- p_owner is the only admin. Memberships are backdated so a match moved into the past is
  -- covered by them.
  create function verify_paf300.community(p_owner text, p_name text, p_members text[])
  returns uuid language plpgsql as $f$
  declare v uuid; m text;
  begin
    perform verify_paf300.as_user(p_owner);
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
        values (v, verify_paf300.uid(m), 'member', 'active', now(), now());
    end loop;
    update public.community_members
      set valid_from = now() - interval '90 days', activated_at = now() - interval '90 days'
      where community_id = v;
    alter table public.community_members enable trigger community_member_guard;
    set constraints all deferred;
    return v;
  end $f$;

  -- A League without an end that started 60 days ago (the command refuses a past start date).
  create function verify_paf300.league(p_owner text, p_community uuid, p_name text)
  returns uuid language plpgsql as $f$
  declare v uuid;
  begin
    perform verify_paf300.as_user(p_owner);
    perform public.create_league(gen_random_uuid(), p_community, p_name, 'manual',
      (now() at time zone 'Europe/Madrid')::date);
    select id into v from public.leagues where community_id = p_community and name = p_name;
    update public.leagues set start_at = now() - interval '60 days' where id = v;
    return v;
  end $f$;

  -- A match p_days after today, 19:00; SQL cannot upload the publication photo. The publisher is
  -- registered by publishing.
  create function verify_paf300.publish(p_owner text, p_community uuid, p_venue text,
    p_days integer, p_extra jsonb default '{}')
  returns uuid language plpgsql as $f$
  declare v uuid;
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger lock_match_photo_publication;
    set constraints all deferred;
    perform verify_paf300.as_user(p_owner);
    v := public.publish_match_event(gen_random_uuid(), jsonb_build_object(
      'community_id', p_community,
      'date', to_char((now() at time zone 'Europe/Madrid')::date + p_days, 'YYYY-MM-DD'),
      'start_time', '19:00',
      'event_type', 'competitive',
      'visibility', 'community_open',
      'team_assignment_mode', 'POST_MATCH_TEAMS',
      'venue_name', p_venue,
      'maps_url', 'https://www.google.com/maps/search/Madrid',
      'duration_minutes', 90) || p_extra, '{}');
    set constraints all immediate;
    alter table public.match_events enable trigger lock_match_photo_publication;
    set constraints all deferred;
    return v;
  end $f$;

  create function verify_paf300.join_match(p_match uuid, p_names text[])
  returns void language plpgsql as $f$
  declare m text;
  begin
    foreach m in array p_names loop
      perform verify_paf300.as_user(m);
      perform public.submit_match_registration(p_match);
    end loop;
  end $f$;

  -- What no RPC can do: move a match into the past.
  create function verify_paf300.past(p_match uuid, p_ago interval default '1 day')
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

  -- A played match: published by p_players[1], joined by the others, moved into the past.
  create function verify_paf300.played(p_community uuid, p_venue text, p_players text[],
    p_extra jsonb default '{}', p_ago interval default '1 day')
  returns uuid language plpgsql as $f$
  declare v uuid;
  begin
    v := verify_paf300.publish(p_players[1], p_community, p_venue, 3, p_extra);
    perform verify_paf300.join_match(v, p_players[2:]);
    perform verify_paf300.past(v, p_ago);
    return v;
  end $f$;

  create function verify_paf300.pair(p_names text[]) returns jsonb language sql as $f$
    select jsonb_agg(verify_paf300.uid(x.name) order by x.n)
      from unnest(p_names) with ordinality x(name, n)
  $f$;

  -- '6-3 4-6': every set finished.
  create function verify_paf300.sets(p_score text) returns jsonb language sql as $f$
    select jsonb_agg(jsonb_build_object('position', s.n,
        'team_a_games', split_part(s.v, '-', 1)::int,
        'team_b_games', split_part(s.v, '-', 2)::int, 'completed', true) order by s.n)
      from unnest(string_to_array(p_score, ' ')) with ordinality s(v, n)
  $f$;

  create function verify_paf300.played_local(p_match uuid) returns jsonb language plpgsql as $f$
  declare v_at timestamptz; v_local timestamp;
  begin
    select starts_at into v_at from public.match_events where id = p_match;
    v_local := v_at at time zone 'Europe/Madrid';
    return jsonb_build_object(
      'local', to_char(v_local, 'YYYY-MM-DD HH24:MI:SS'),
      'offset_seconds', extract(epoch from (v_local - (v_at at time zone 'UTC')))::integer,
      'instant', to_char(v_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  end $f$;

  create function verify_paf300.proposal(p_match uuid, p_group integer default 1)
  returns uuid language sql as $f$
    select id from public.match_event_result_proposals
      where match_event_id = p_match and group_number = p_group
  $f$;

  create function verify_paf300.submit(p_by text, p_match uuid, p_team_a text[], p_team_b text[],
    p_score text default '6-3 6-4', p_group integer default 1, p_court text default 'Court 2')
  returns uuid language plpgsql as $f$
  begin
    perform verify_paf300.as_user(p_by);
    perform public.submit_match_event_result(p_match, p_group,
      jsonb_build_object('team_a', verify_paf300.pair(p_team_a), 'team_b', verify_paf300.pair(p_team_b)),
      verify_paf300.sets(p_score), verify_paf300.played_local(p_match), p_court, gen_random_uuid());
    return verify_paf300.proposal(p_match, p_group);
  end $f$;

  create function verify_paf300.approve(p_by text, p_proposal uuid) returns void
  language plpgsql as $f$
  begin
    perform verify_paf300.as_user(p_by);
    perform public.review_match_event_result(p_proposal, 1, 'approve', null, null, gen_random_uuid());
  end $f$;

  create function verify_paf300.dispute(p_by text, p_proposal uuid, p_code text, p_note text)
  returns void language plpgsql as $f$
  begin
    perform verify_paf300.as_user(p_by);
    perform public.review_match_event_result(p_proposal, 1, 'reject', p_code, p_note,
      gen_random_uuid());
  end $f$;

  -- Back-dates a sent result, as if it had been sent p_ago before now.
  create function verify_paf300.sent_ago(p_proposal uuid, p_ago interval) returns void
  language plpgsql as $f$
  begin
    set constraints all immediate;
    alter table public.match_event_result_proposal_versions
      disable trigger match_result_proposal_version_immutable;
    alter table public.match_event_result_proposals
      disable trigger match_result_proposal_transition_guard;
    update public.match_event_result_proposal_versions
      set submitted_at = now() - p_ago,
          review_deadline_at = now() - p_ago + interval '48 hours'
      where proposal_id = p_proposal;
    update public.match_event_result_proposals
      set submitted_at = now() - p_ago,
          review_deadline_at = now() - p_ago + interval '48 hours'
      where id = p_proposal;
    set constraints all immediate;
    alter table public.match_event_result_proposal_versions
      enable trigger match_result_proposal_version_immutable;
    alter table public.match_event_result_proposals
      enable trigger match_result_proposal_transition_guard;
    set constraints all deferred;
  end $f$;

  -- A correction of a confirmed result with a corrected score in review; returns its id.
  create function verify_paf300.corrected(p_requester text, p_enterer text, p_proposal uuid,
    p_team_a text[], p_team_b text[], p_score text) returns uuid language plpgsql as $f$
  declare v_base uuid; v_amendment uuid; v_match uuid;
  begin
    select id, match_event_id into v_base, v_match from (
      select c.id, p.match_event_id from public.match_event_result_confirmations c
        join public.match_event_result_proposals p on p.id = c.proposal_id
        where p.id = p_proposal) x;
    perform verify_paf300.as_user(p_requester);
    perform public.request_result_amendment(p_proposal, v_base, 'The score is the other way round',
      gen_random_uuid(), 'SCORE');
    select id into v_amendment from public.result_amendment_requests where proposal_id = p_proposal;
    perform verify_paf300.as_user(p_enterer);
    perform public.submit_result_amendment_candidate(v_amendment, v_base,
      jsonb_build_object('team_a', verify_paf300.pair(p_team_a), 'team_b', verify_paf300.pair(p_team_b)),
      verify_paf300.sets(p_score), verify_paf300.played_local(v_match), gen_random_uuid(),
      null, 'Court 2');
    return v_amendment;
  end $f$;

  create function verify_paf300.dispute_correction(p_by text, p_amendment uuid) returns void
  language plpgsql as $f$
  declare v_base uuid; v_version bigint;
  begin
    select base_confirmation_id, candidate_version into v_base, v_version
      from public.result_amendment_requests where id = p_amendment;
    perform verify_paf300.as_user(p_by);
    perform public.review_result_amendment(p_amendment, v_base, v_version, 'reject', gen_random_uuid(),
      'SCORE_INCORRECT', 'The first score was right');
  end $f$;
end $seed$;
