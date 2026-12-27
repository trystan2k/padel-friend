do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf277.onboard('s09-es', 'Maximiliano Fernandez de la Torre', 3.5);
  perform verify_paf277.onboard('s09-pt', 'Bartholomeu Albuquerque Vasconcelos', 3.5);
  perform verify_paf277.onboard('s09-organizer', 'Constanza Villalobos Etxeberria', 3.5);
  perform verify_paf277.onboard('s09-fourth', 'Leopoldo Magalhaes Sobrinho', 3.5);
  c := verify_paf277.community('s09-organizer', 'Comunidad de Padel Sierra de Guadarrama',
    array['s09-es', 's09-pt', 's09-fourth']);
  perform verify_paf277.played('s09-organizer', c,
    'Complejo Deportivo Municipal Santa Maria de la Esperanza',
    array['s09-es', 's09-pt'], array['s09-organizer', 's09-fourth'],
    interval '3 hours', array['s09-es'], '7-6,4-6,7-5');
  -- A newer notice, so the inbox holds a match row too.
  m := verify_paf277.publish('s09-organizer', c,
    'Polideportivo Universitario Nuestra Senora de la Victoria', 3,
    '{"court_notes":"Pista central cubierta numero 12"}');
end $seed$;
