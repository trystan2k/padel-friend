-- Helpers for this issue's seed files. They live in their own schema, unreachable through the API.
do $seed$
begin
  create schema verify_paf291;
  revoke all on schema verify_paf291 from public, anon, authenticated;

  create function verify_paf291.uid(p_name text) returns uuid language sql as $f$
    select id from auth.users where email = 'verify.' || p_name || '@example.com'
  $f$;

  -- The RPCs read the caller from the request claims.
  create function verify_paf291.as_user(p_name text) returns uuid language plpgsql as $f$
  declare v uuid := verify_paf291.uid(p_name);
  begin
    if v is null then raise exception 'missing account %', p_name; end if;
    perform set_config('request.jwt.claims',
      json_build_object('sub', v, 'role', 'authenticated')::text, true);
    return v;
  end $f$;

  create function verify_paf291.onboard(p_name text, p_display text, p_level numeric default 3.5)
  returns void language plpgsql as $f$
  begin
    perform verify_paf291.as_user(p_name);
    perform public.onboard_player_with_availability(p_display, 'EITHER', p_level);
  end $f$;

  -- Memberships are backdated so a match moved into the past is covered by them.
  create function verify_paf291.community(p_owner text, p_name text, p_members text[],
    p_visibility text default 'private', p_policy text default 'instant')
  returns uuid language plpgsql as $f$
  declare v uuid; m text;
  begin
    perform verify_paf291.as_user(p_owner);
    v := public.create_community(p_name => p_name,
      p_visibility => p_visibility::public.community_visibility,
      p_join_policy => p_policy::public.community_join_policy, p_city_label => 'Madrid');
    update public.communities set settings = coalesce(settings, '{}'::jsonb)
      || jsonb_build_object('admin_defaults', jsonb_build_object('timezone', 'Europe/Madrid',
        'currency', 'EUR', 'member_created_leagues_enabled', true))
      where id = v;
    set constraints all immediate;
    alter table public.community_members disable trigger community_member_guard;
    foreach m in array p_members loop
      insert into public.community_members(community_id, user_id, role, status, valid_from, activated_at)
        values (v, verify_paf291.uid(m), 'member', 'active', now(), now());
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
  create function verify_paf291.publish(p_owner text, p_community uuid, p_venue text,
    p_days integer, p_extra jsonb default '{}', p_invitees text[] default '{}')
  returns uuid language plpgsql as $f$
  declare v uuid;
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger lock_match_photo_publication;
    set constraints all deferred;
    perform verify_paf291.as_user(p_owner);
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
      array(select verify_paf291.uid(x) from unnest(p_invitees) x));
    set constraints all immediate;
    alter table public.match_events enable trigger lock_match_photo_publication;
    set constraints all deferred;
    return v;
  end $f$;

  create function verify_paf291.join_match(p_match uuid, p_names text[])
  returns void language plpgsql as $f$
  declare m text;
  begin
    foreach m in array p_names loop
      perform verify_paf291.as_user(m);
      perform public.submit_match_registration(p_match);
    end loop;
  end $f$;

  create function verify_paf291.attempt(p_match uuid, p_name text) returns uuid language sql as $f$
    select current_attempt_id from public.match_event_registrations
      where match_event_id = p_match and user_id = verify_paf291.uid(p_name)
  $f$;

  create function verify_paf291.leave(p_match uuid, p_name text) returns void language plpgsql as $f$
  begin
    perform verify_paf291.as_user(p_name);
    perform public.withdraw_match_registration(p_match, verify_paf291.attempt(p_match, p_name),
      gen_random_uuid());
  end $f$;

  create function verify_paf291.remove(p_owner text, p_match uuid, p_name text, p_reason text)
  returns void language plpgsql as $f$
  begin
    perform verify_paf291.as_user(p_owner);
    perform public.remove_match_registration(p_match, verify_paf291.uid(p_name),
      verify_paf291.attempt(p_match, p_name), p_reason, gen_random_uuid());
  end $f$;

  -- What no RPC can do: move the registration cutoff, or the whole match, into the past. The
  -- cutoff is then processed here, as the scheduled job would.
  create function verify_paf291.close(p_match uuid, p_starts_ago interval default null)
  returns void language plpgsql as $f$
  begin
    set constraints all immediate;
    alter table public.match_events disable trigger match_event_immutable;
    update public.match_events
      set starts_at = coalesce(date_trunc('minute', now()) - p_starts_ago, starts_at),
          registration_cutoff_at = coalesce(
            date_trunc('minute', now()) - p_starts_ago - interval '1 hour',
            date_trunc('minute', now()) - interval '1 minute')
      where id = p_match;
    alter table public.match_events enable trigger match_event_immutable;
    set constraints all deferred;
    perform public.process_match_event_registration_cutoff(p_match);
    set constraints all immediate;
    set constraints all deferred;
  end $f$;
end $seed$;
