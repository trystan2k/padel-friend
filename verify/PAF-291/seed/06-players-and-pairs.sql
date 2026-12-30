do $seed$
declare c uuid; c2 uuid; m uuid; l uuid; v uuid; team_a uuid[]; team_b uuid[]; r record;
begin
  perform verify_paf291.onboard('s06-organizer', 'Elena Robles', 3.5);
  perform verify_paf291.onboard('s06-player', 'Marco Ibarra', 3.5);
  perform verify_paf291.onboard('s06-p1', 'Laura Sanz', 3);
  perform verify_paf291.onboard('s06-p2', 'Diego Castaño', 4);
  perform verify_paf291.onboard('s06-p3', 'Paula Herrero', 3.5);
  perform verify_paf291.onboard('s06-p4', 'Javier Montes', 3);
  perform verify_paf291.onboard('s06-p5', 'Clara Otero', 4);
  perform verify_paf291.onboard('s06-p6', 'Sergio Blanco', 3.5);
  perform verify_paf291.onboard('s06-p7', 'Lidia Cano', 3);
  perform verify_paf291.onboard('s06-p8', 'Adrian Rey', 4);
  perform verify_paf291.onboard('s06-outsider', 'Rosa Valle', 3.5);
  c := verify_paf291.community('s06-organizer', 'Gum Padel',
    array['s06-player','s06-p1','s06-p2','s06-p3','s06-p4','s06-p5','s06-p6','s06-p7','s06-p8'], 'public');
  m := verify_paf291.publish('s06-organizer', c, 'Gum Pairs Court', 3,
    '{"team_assignment_mode":"PREDEFINED_TEAMS"}');
  perform verify_paf291.join_match(m, array['s06-player','s06-p1','s06-p2','s06-p3','s06-p4','s06-p5','s06-p6','s06-p7','s06-p8']);
  perform verify_paf291.as_user('s06-organizer');
  team_a := array[verify_paf291.attempt(m, 's06-organizer'), verify_paf291.attempt(m, 's06-player')];
  team_b := array[verify_paf291.attempt(m, 's06-p1'), verify_paf291.attempt(m, 's06-p2')];
  perform public.set_match_event_planned_pairs(m, 1, gen_random_uuid(), team_a, team_b);
  m := verify_paf291.publish('s06-organizer', c, 'Gum Queue Court', 4, '{"maximum_registrations":6}');
  perform verify_paf291.join_match(m, array['s06-player','s06-p1','s06-p2','s06-p3','s06-p4']);
end $seed$;
