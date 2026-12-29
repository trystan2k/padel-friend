do $seed$
declare c uuid; c2 uuid; m uuid; l uuid; v uuid; team_a uuid[]; team_b uuid[]; r record;
begin
  perform verify_paf291.onboard('s08-organizer', 'Carmen Leal', 3.5);
  perform verify_paf291.onboard('s08-player', 'Nicolas Ferrer', 3.5);
  perform verify_paf291.onboard('s08-p1', 'Daniela Pons', 3);
  perform verify_paf291.onboard('s08-p2', 'Ismael Cruz', 4);
  c := verify_paf291.community('s08-organizer', 'Ivy Padel', array['s08-player','s08-p1','s08-p2']);
  m := verify_paf291.publish('s08-organizer', c, 'Ivy Single Court', 3);
  perform verify_paf291.join_match(m, array['s08-player','s08-p1','s08-p2']);
  m := verify_paf291.publish('s08-organizer', c, 'Ivy Pairs Court', 4,
    '{"team_assignment_mode":"PREDEFINED_TEAMS"}');
  perform verify_paf291.join_match(m, array['s08-player','s08-p1','s08-p2']);
  m := verify_paf291.publish('s08-organizer', c, 'Ivy Change Court', 5);
  perform verify_paf291.join_match(m, array['s08-player']);
end $seed$;
