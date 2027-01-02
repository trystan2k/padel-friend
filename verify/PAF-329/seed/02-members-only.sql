do $seed$
declare c uuid;
begin
  perform verify_paf329.onboard('s02-admin', 'Irene Campos', 4.2);
  perform verify_paf329.onboard('s02-p1', 'Mateo Rios', 4);
  perform verify_paf329.onboard('s02-p2', 'Nora Vidal', 3.6);
  perform verify_paf329.onboard('s02-p3', 'Pau Serra', 3.1);
  perform verify_paf329.onboard('s02-outsider', 'Olga Ferrer', 3.4);
  c := verify_paf329.community('s02-admin', 'Cedar Padel', array['s02-p1', 's02-p2', 's02-p3'], 'private');
  perform verify_paf329.league('s02-admin', c, 'Cedar Season');
end $seed$;
