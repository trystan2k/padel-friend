do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf272.onboard('s09-es', 'Maximiliano Fernandez de la Torre', 3.8);
  perform verify_paf272.onboard('s09-pt', 'Bartholomeu Albuquerque Vasconcelos', 3.7);
  perform verify_paf272.onboard('s09-organizer', 'Ana Moreno', 3.6);
  perform verify_paf272.onboard('s09-carlos', 'Carlos Diaz', 4.1);
  c := verify_paf272.community('s09-organizer', 'Comunidad de Padel Sierra de Guadarrama',
    array['s09-es', 's09-pt', 's09-carlos']);
  m := verify_paf272.publish('s09-organizer', c,
    'Complejo Deportivo Municipal Santa Maria de la Esperanza', 3,
    '{"court_notes":"Pista central cubierta numero 12"}');
  perform verify_paf272.join_match(m, array['s09-es', 's09-pt', 's09-carlos']);
end $seed$;
