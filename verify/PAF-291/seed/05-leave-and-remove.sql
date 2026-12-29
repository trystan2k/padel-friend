do $seed$
declare c uuid; c2 uuid; m uuid; l uuid; v uuid; team_a uuid[]; team_b uuid[]; r record;
begin
  perform verify_paf291.onboard('s05-organizer', 'Julia Campos', 3.5);
  perform verify_paf291.onboard('s05-player', 'Andres Peña', 3.5);
  perform verify_paf291.onboard('s05-removed', 'Noa Vega', 3.5);
  c := verify_paf291.community('s05-organizer', 'Fir Padel', array['s05-player','s05-removed']);
  m := verify_paf291.publish('s05-organizer', c, 'Fir Open Court', 3);
  perform verify_paf291.join_match(m, array['s05-player','s05-removed']);
  m := verify_paf291.publish('s05-organizer', c, 'Fir Closed Court', 4);
  perform verify_paf291.join_match(m, array['s05-player','s05-removed']);
  perform verify_paf291.leave(m, 's05-player');
  perform verify_paf291.remove('s05-organizer', m, 's05-removed', 'Court changed to a smaller one');
  perform verify_paf291.close(m);
end $seed$;
