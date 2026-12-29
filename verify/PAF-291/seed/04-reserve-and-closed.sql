do $seed$
declare c uuid; c2 uuid; m uuid; l uuid; v uuid; team_a uuid[]; team_b uuid[]; r record;
begin
  perform verify_paf291.onboard('s04-organizer', 'Gael Moreno', 3.5);
  perform verify_paf291.onboard('s04-joiner', 'Sara Pizarro', 3.5);
  perform verify_paf291.onboard('s04-leaver', 'Mateo Luna', 3.5);
  perform verify_paf291.onboard('s04-p1', 'Ines Cabo', 3.5);
  perform verify_paf291.onboard('s04-p2', 'Raul Nieto', 3.5);
  perform verify_paf291.onboard('s04-p3', 'Elsa Duran', 3.5);
  c := verify_paf291.community('s04-organizer', 'Elm Padel',
    array['s04-joiner','s04-leaver','s04-p1','s04-p2','s04-p3']);
  m := verify_paf291.publish('s04-organizer', c, 'Elm Queue Court', 3, '{"maximum_registrations":6}');
  perform verify_paf291.join_match(m, array['s04-leaver','s04-p1','s04-p2']);
  m := verify_paf291.publish('s04-organizer', c, 'Elm Limit Court', 4, '{"maximum_registrations":4}');
  perform verify_paf291.join_match(m, array['s04-p1','s04-p2','s04-p3']);
  m := verify_paf291.publish('s04-organizer', c, 'Elm Closed Court', 5);
  perform verify_paf291.join_match(m, array['s04-p1','s04-p2','s04-p3','s04-leaver']);
  perform verify_paf291.close(m);
end $seed$;
