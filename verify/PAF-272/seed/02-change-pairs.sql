do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf272.onboard('s02-organizer', 'Ana Moreno', 3.7);
  perform verify_paf272.onboard('s02-player', 'Tomas Roca', 3.8);
  perform verify_paf272.onboard('s02-pedro', 'Pedro Lima', 3.6);
  perform verify_paf272.onboard('s02-carlos', 'Carlos Diaz', 4.1);
  c := verify_paf272.community('s02-organizer', 'Eastside Padel',
    array['s02-player', 's02-pedro', 's02-carlos']);
  m := verify_paf272.publish('s02-organizer', c, 'Padel Arena East', 3);
  perform verify_paf272.join_match(m, array['s02-player', 's02-pedro', 's02-carlos']);
  -- Tomas with Ana.
  perform verify_paf272.set_pairs('s02-organizer', m,
    array['s02-organizer', 's02-player'], array['s02-pedro', 's02-carlos']);
end $seed$;
