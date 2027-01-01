do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf309.onboard('s11-es-organizer', 'Maximiliano Alburquerque Etxebarria', 3.6);
  perform verify_paf309.onboard('s11-partner', 'Encarnacion Fuentes Santamaria', 3.5);
  perform verify_paf309.onboard('s11-guest', 'Guillermina Fernandez de Cordoba y Villanueva', 4.6);
  perform verify_paf309.onboard('s11-above', 'Bartolome Zubizarreta Carvajal Arriaga', 4.8);
  perform verify_paf309.onboard('s11-pt-organizer', 'Joaquina Vasconcelos Albuquerque de Sequeira', 3.6);
  perform verify_paf309.onboard('s11-pt-p1', 'Hermenegilda Santamaria Figueiredo', 3.5);
  perform verify_paf309.onboard('s11-pt-invitee', 'Florencio Nascimento Cavalcanti', 3.8);
  c := verify_paf309.community('s11-es-organizer', 'Asociacion Deportiva de Padel Santa Engracia',
  array['s11-partner', 's11-above']);
  m := verify_paf309.publish('s11-es-organizer', c, 'Polideportivo Universitario de la Almudena', 3, '{"restriction_enabled":true,"min_level":3.0,"max_level":4.0}');
  perform verify_paf309.join_match(m, array['s11-partner', 's11-guest', 's11-above']);
  perform verify_paf309.mark_provisional('s11-guest', m, 's11-es-organizer', 4.6);
  c := verify_paf309.community('s11-pt-organizer', 'Associacao Desportiva de Padel das Laranjeiras',
  array['s11-pt-p1', 's11-pt-invitee'], 'private');
  m := verify_paf309.publish('s11-pt-organizer', c, 'Complexo Desportivo Municipal das Laranjeiras', 3,
  '{"event_type":"friendly","restriction_enabled":true,"min_level":3.0,"max_level":4.5,"visibility":"invite_only"}', array['s11-pt-invitee', 's11-pt-p1']);
  perform verify_paf309.join_match(m, array['s11-pt-p1']);
end $seed$;
