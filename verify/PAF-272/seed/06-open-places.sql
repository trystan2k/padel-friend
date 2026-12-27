do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf272.onboard('s06-player', 'Tomas Roca', 3.2);
  perform verify_paf272.onboard('s06-organizer', 'Ana Moreno', 3.2);
  perform verify_paf272.onboard('s06-pedro', 'Pedro Lima', 3.2);
  perform verify_paf272.onboard('s06-laura', 'Laura Mendes', 3.2);
  perform verify_paf272.onboard('s06-carlos', 'Carlos Diaz', 3.2);
  c := verify_paf272.community('s06-organizer', 'Harbour Padel',
    array['s06-player', 's06-pedro', 's06-laura', 's06-carlos']);
  -- Joinable: two of four places taken.
  m := verify_paf272.publish('s06-organizer', c, 'Club de Padel Norte', 3);
  perform verify_paf272.join_match(m, array['s06-pedro']);
  -- Full: capped at the four registered.
  m := verify_paf272.publish('s06-organizer', c, 'Full House Courts', 4,
    '{"maximum_registrations":4}');
  perform verify_paf272.join_match(m, array['s06-pedro', 's06-laura', 's06-carlos']);
  -- Outside the player's level.
  m := verify_paf272.publish('s06-organizer', c, 'Elite Level Courts', 5,
    '{"restriction_enabled":true,"min_level":6,"max_level":7}');
end $seed$;
