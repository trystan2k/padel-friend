do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf309.onboard('s02-organizer', 'Ines Vidal', 3.6);
  perform verify_paf309.onboard('s02-p1', 'Hugo Marin', 3.5);
  perform verify_paf309.onboard('s02-p2', 'Nuria Gil', 3.6);
  perform verify_paf309.onboard('s02-p3', 'Pablo Reyes', 3.5);
  perform verify_paf309.onboard('s02-asker', 'Carla Duque', 3.4);
  perform verify_paf309.onboard('s02-late', 'Marcos Leon', 3.3);
  perform verify_paf309.onboard('s02-below', 'Sergio Pons', 2.4);
  perform verify_paf309.onboard_unrated('s02-unrated', 'Lucia Ferrer');
  c := verify_paf309.community('s02-organizer', 'Indigo Padel',
  array['s02-p1', 's02-p2', 's02-p3', 's02-below', 's02-unrated']);
  m := verify_paf309.publish('s02-organizer', c, 'Indigo Reserve Court', 3, '{"maximum_registrations":6}');
  perform verify_paf309.join_match(m, array['s02-p1', 's02-p2', 's02-p3']);
  perform verify_paf309.join_match(m, array['s02-asker']);
  m := verify_paf309.publish('s02-organizer', c, 'Indigo Limit Court', 4, '{"maximum_registrations":4}');
  perform verify_paf309.join_match(m, array['s02-late', 's02-p1', 's02-p2', 's02-p3']);
  m := verify_paf309.publish('s02-organizer', c, 'Indigo Flags Court', 5, '{"restriction_enabled":true,"min_level":3.0,"max_level":4.0}');
  perform verify_paf309.join_match(m, array['s02-below', 's02-unrated']);
end $seed$;
