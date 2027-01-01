do $seed$
declare c uuid; l uuid;
begin
  perform verify_paf329.onboard('s12-pt', 'Joaquina Vasconcelos Albuquerque', 4.3);
  perform verify_paf329.onboard('s12-es', 'Maximiliano Alburquerque Etxebarria', 3.8);
  perform verify_paf329.onboard('s12-p1', 'Guillermina Fernandez de Cordoba', 4);
  perform verify_paf329.onboard('s12-p2', 'Bartolome Zubizarreta Carvajal', 3.5);
  perform verify_paf329.onboard('s12-p3', 'Encarnacion Fuentes Santamaria', 3.3);
  c := verify_paf329.community('s12-pt', 'Asociacion Deportiva de Padel Santa Engracia', array['s12-es', 's12-p1', 's12-p2', 's12-p3']);
  perform verify_paf329.backdate_members(c);
  l := verify_paf329.league('s12-pt', c, 'Liga de Primavera del Polideportivo', null);
  perform verify_paf329.backdate_league(l, 40);
  perform verify_paf329.result(array['s12-p1', 's12-es', 's12-pt', 's12-p2'], c, l, 'Polideportivo Universitario de la Almudena', 20);
  perform verify_paf329.close('s12-pt', l);
  l := verify_paf329.league('s12-pt', c, 'Torneio de Outono das Laranjeiras', 60);
  perform verify_paf329.backdate_league(l, 16);
  perform verify_paf329.result(array['s12-p1', 's12-pt', 's12-es', 's12-p2'], c, l, 'Complexo Desportivo das Laranjeiras', 5);
  perform verify_paf329.result(array['s12-es', 's12-p1', 's12-pt', 's12-p3'], c, l, 'Complexo Desportivo das Laranjeiras', 2);
end $seed$;
