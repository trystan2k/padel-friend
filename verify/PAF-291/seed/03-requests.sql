do $seed$
declare c uuid; c2 uuid; m uuid; l uuid; v uuid; team_a uuid[]; team_b uuid[]; r record;
begin
  perform verify_paf291.onboard('s03-organizer', 'Vera Lamas', 2.5);
  perform verify_paf291.onboard('s03-first', 'Ivan Prieto', 4);
  perform verify_paf291.onboard('s03-second', 'Celia Roman', 4);
  perform verify_paf291.onboard('s03-returning', 'Dario Funes', 2.5);
  c := verify_paf291.community('s03-organizer', 'Dogwood Padel',
    array['s03-first','s03-second','s03-returning']);
  perform verify_paf291.publish('s03-organizer', c, 'Dogwood Friendly Court', 3,
    '{"restriction_enabled":true,"min_level":2.0,"max_level":3.0}');
  perform verify_paf291.publish('s03-organizer', c, 'Dogwood Unranked Court', 4,
    '{"event_type":"competitive","restriction_enabled":true,"min_level":2.0,"max_level":3.0}');
  m := verify_paf291.publish('s03-returning', c, 'Dogwood Returning Court', 5,
    '{"restriction_enabled":true,"min_level":2.0,"max_level":3.0}');
  perform verify_paf291.leave(m, 's03-returning');
  -- A range must include its organizer at publication; their level moves past it afterwards.
  update public.global_player_ratings set mu = 5, display_level = 5, highest_display_level = 5
    where user_id = verify_paf291.uid('s03-returning');
end $seed$;
