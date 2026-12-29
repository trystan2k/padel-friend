do $seed$
declare c uuid; m uuid;
  three text[] := array['s02-p1', 's02-p2', 's02-p3'];
begin
  perform verify_paf410.onboard('s02-host', 'Marta Leal');
  perform verify_paf410.onboard('s02-p1', 'Davi Rocha');
  perform verify_paf410.onboard('s02-p2', 'Clara Nobre');
  perform verify_paf410.onboard('s02-p3', 'Nico Teixeira');
  perform verify_paf410.onboard('s02-invitee', 'Alma Viegas');
  c := verify_paf410.community('s02-host', 'Laurel Padel', three || array['s02-invitee']);

  m := verify_paf410.publish('s02-host', c, 'Laurel Filling Court', 2,
    '{"maximum_registrations":8}', array['s02-invitee']);
  perform verify_paf410.join_match(m, three);
  m := verify_paf410.publish('s02-host', c, 'Laurel Queue Court', 3,
    '{"maximum_registrations":7}', array['s02-invitee']);
  perform verify_paf410.join_match(m, three);
end $seed$;
