do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s02-admin', 'Bea Cuesta');
  perform verify_paf300.onboard('s02-organizer', 'Marta Luque');
  perform verify_paf300.onboard('s02-opp', 'Hugo Serra');
  perform verify_paf300.onboard('s02-p3', 'Lola Ferrer');
  perform verify_paf300.onboard('s02-p4', 'Raul Pina');
  c := verify_paf300.community('s02-admin', 'Birch Padel',
    array['s02-organizer', 's02-opp', 's02-p3', 's02-p4']);
  m := verify_paf300.played(c, 'Birch Friendly Court', array['s02-organizer', 's02-opp', 's02-p3', 's02-p4'], '{"event_type":"friendly"}');
end $seed$;
