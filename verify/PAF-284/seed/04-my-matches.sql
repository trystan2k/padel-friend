do $seed$
declare c uuid; m uuid; v_start timestamptz; v_version bigint;
begin
  perform verify_paf284.onboard('s04-organizer', 'Bruno Teles');
  perform verify_paf284.onboard('s04-player', 'Rita Gomes');
  perform verify_paf284.onboard('s04-p1', 'Luis Amaral');
  perform verify_paf284.onboard('s04-p2', 'Ines Duarte');
  perform verify_paf284.onboard('s04-p3', 'Paulo Neves');
  c := verify_paf284.community('s04-organizer', 'Willow Padel',
    array['s04-player', 's04-p1', 's04-p2', 's04-p3']);

  m := verify_paf284.publish('s04-organizer', c, 'Willow Cancelled Court', 1);
  perform verify_paf284.join_match(m, array['s04-player', 's04-p1', 's04-p2']);
  perform verify_paf284.cancel('s04-organizer', m);

  -- A new start time asks every accepted player to confirm again.
  m := verify_paf284.publish('s04-organizer', c, 'Willow Changed Court', 2);
  perform verify_paf284.join_match(m, array['s04-player', 's04-p1', 's04-p2']);
  select starts_at, version into v_start, v_version from public.match_events where id = m;
  perform verify_paf284.as_user('s04-organizer');
  perform public.edit_match_event(m, v_version, jsonb_build_object('starts_at',
    to_char((v_start + interval '1 hour') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    gen_random_uuid());

  m := verify_paf284.publish('s04-organizer', c, 'Willow Next Court', 3,
    '{"court_notes":"Court 3, by the entrance"}');
  perform verify_paf284.join_match(m, array['s04-player', 's04-p1', 's04-p2']);

  perform verify_paf284.publish('s04-organizer', c, 'Willow Invite Court', 4, '{}',
    array['s04-player']);

  m := verify_paf284.publish('s04-organizer', c, 'Willow Second Court', 5);
  perform verify_paf284.join_match(m, array['s04-player', 's04-p1', 's04-p2']);

  m := verify_paf284.publish('s04-player', c, 'Willow Own Court', 6);
  perform verify_paf284.join_match(m, array['s04-p1', 's04-p2', 's04-p3']);

  m := verify_paf284.publish('s04-organizer', c, 'Willow Reserve Court', 7,
    '{"maximum_registrations":8}');
  perform verify_paf284.join_match(m, array['s04-p1', 's04-p2', 's04-p3', 's04-player']);
end $seed$;
