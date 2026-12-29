do $seed$
declare c uuid; c2 uuid; m uuid; l uuid; v uuid; team_a uuid[]; team_b uuid[]; r record;
begin
  perform verify_paf291.onboard('s10-organizer', 'Maximiliano Alburquerque Santillana', 3.5);
  perform verify_paf291.onboard('s10-p1', 'Guillermina Etxebarria Vasconcelos', 3);
  perform verify_paf291.onboard('s10-p2', 'Bartholomew Featherstonehaugh', 4);
  perform verify_paf291.onboard('s10-p3', 'Anunciación Villavicencio', 3.5);
  perform verify_paf291.onboard('s10-p4', 'Sebastião Albuquerque Figueiredo', 3);
  perform verify_paf291.onboard('s10-p5', 'Konstantinos Papadopoulos', 4);
  perform verify_paf291.onboard('s10-es', 'Ximena Lorca', 3.5);
  perform verify_paf291.onboard('s10-pt', 'Joana Pires', 3.5);
  perform verify_paf291.onboard('s10-en', 'Harriet Coles', 3.5);
  c := verify_paf291.community('s10-organizer', 'Kapok Padel',
    array['s10-p1','s10-p2','s10-p3','s10-p4','s10-p5','s10-es','s10-pt','s10-en']);
  m := verify_paf291.publish('s10-organizer', c, 'Polideportivo Universitario de la Almudena Norte', 3,
    '{"event_type":"competitive"}');
  perform verify_paf291.join_match(m, array['s10-p1','s10-p2','s10-p3','s10-p4']);
  m := verify_paf291.publish('s10-organizer', c, 'Complexo Desportivo Municipal das Laranjeiras', 4,
    '{"maximum_registrations":6}');
  perform verify_paf291.join_match(m, array['s10-p1','s10-p2','s10-p3','s10-p4','s10-p5']);
end $seed$;
