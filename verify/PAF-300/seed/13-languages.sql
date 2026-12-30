do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s13-admin', 'Berta Llorente');
  perform verify_paf300.onboard('s13-es', 'Maximiliano Alburquerque');
  perform verify_paf300.onboard('s13-pt', 'Joaquina Vasconcelos');
  perform verify_paf300.onboard('s13-organizer', 'Guillermina Etxebarria');
  perform verify_paf300.onboard('s13-p1', 'Bartolome Villanueva');
  perform verify_paf300.onboard('s13-p2', 'Encarnacion Fuentes');
  perform verify_paf300.onboard('s13-p3', 'Florencio Santamaria');
  perform verify_paf300.onboard('s13-p4', 'Hermenegilda Arriaga');
  perform verify_paf300.onboard('s13-p5', 'Leopoldo Carvajal');
  perform verify_paf300.onboard('s13-p6', 'Macarena Zubizarreta');
  c := verify_paf300.community('s13-admin', 'Asociacion Deportiva de Padel Santa Engracia',
    array['s13-es', 's13-pt', 's13-organizer', 's13-p1', 's13-p2', 's13-p3', 's13-p4', 's13-p5', 's13-p6']);
  m := verify_paf300.played(c, 'Polideportivo Universitario de la Almudena ES Record', array['s13-es', 's13-p1', 's13-p2', 's13-p3'], '{}', interval '1 days');
  m := verify_paf300.played(c, 'Complexo Desportivo Municipal das Laranjeiras ES Pending', array['s13-organizer', 's13-p1', 's13-es', 's13-p2'], '{}', interval '2 days');
  perform verify_paf300.submit('s13-organizer', m, array['s13-organizer', 's13-p1'], array['s13-es', 's13-p2'], '6-4 4-6 6-2');
  m := verify_paf300.played(c, 'Riverside Indoor Sports and Leisure Centre ES Correction', array['s13-organizer', 's13-p1', 's13-es', 's13-p2'], '{}', interval '3 days');
  v := verify_paf300.submit('s13-organizer', m, array['s13-organizer', 's13-p1'], array['s13-es', 's13-p2'], '6-4 4-6');
  perform verify_paf300.approve('s13-es', v);
  a := verify_paf300.corrected('s13-organizer', 's13-organizer', v, array['s13-organizer', 's13-p1'], array['s13-es', 's13-p2'], '6-4 4-6 3-6');
  
  m := verify_paf300.played(c, 'Polideportivo Universitario de la Almudena PT Record', array['s13-pt', 's13-p1', 's13-p2', 's13-p3'], '{}', interval '6 days');
  m := verify_paf300.played(c, 'Complexo Desportivo Municipal das Laranjeiras PT Pending', array['s13-organizer', 's13-p1', 's13-pt', 's13-p2'], '{}', interval '7 days');
  perform verify_paf300.submit('s13-organizer', m, array['s13-organizer', 's13-p1'], array['s13-pt', 's13-p2'], '6-4 4-6 6-2');
  m := verify_paf300.played(c, 'Riverside Indoor Sports and Leisure Centre PT Correction', array['s13-organizer', 's13-p1', 's13-pt', 's13-p2'], '{}', interval '8 days');
  v := verify_paf300.submit('s13-organizer', m, array['s13-organizer', 's13-p1'], array['s13-pt', 's13-p2'], '6-4 4-6');
  perform verify_paf300.approve('s13-pt', v);
  a := verify_paf300.corrected('s13-organizer', 's13-organizer', v, array['s13-organizer', 's13-p1'], array['s13-pt', 's13-p2'], '6-4 4-6 3-6');
  
  m := verify_paf300.publish('s13-organizer', c, 'Ciudad Deportiva Valdebebas Norte Groups', 3);
  perform verify_paf300.join_match(m, array['s13-es', 's13-p1', 's13-p2', 's13-p3', 's13-pt', 's13-p4', 's13-p5']);
  perform verify_paf300.past(m);
  perform verify_paf300.submit('s13-organizer', m, array['s13-organizer', 's13-p1'], array['s13-es', 's13-p2'], '6-3 6-4', 1);
  v := verify_paf300.submit('s13-organizer', m, array['s13-p3', 's13-p4'], array['s13-pt', 's13-p5'], '6-2 6-2', 2);
end $seed$;
