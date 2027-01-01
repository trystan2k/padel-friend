do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf309.onboard('s01-organizer', 'Tomas Rivera', 3.8);
  perform verify_paf309.onboard('s01-partner', 'Ana Molina', 3.7);
  perform verify_paf309.onboard('s01-guest', 'Mariana Costa', 3.6);
  perform verify_paf309.onboard('s01-above', 'Rafa Gomez', 4.3);
  perform verify_paf309.onboard('s01-provisional', 'Beatriz Romero', 3.5);
  c := verify_paf309.community('s01-organizer', 'Saffron Padel', array['s01-partner', 's01-above']);
  m := verify_paf309.publish('s01-organizer', c, 'Saffron Arena', 3, '{"restriction_enabled":true,"min_level":3.0,"max_level":4.0}');
  perform verify_paf309.join_match(m, array['s01-partner', 's01-guest', 's01-above', 's01-provisional']);
  perform verify_paf309.mark_provisional('s01-provisional', m, 's01-organizer', 3.5);
end $seed$;
