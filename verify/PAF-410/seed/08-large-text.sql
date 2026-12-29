do $seed$
declare c uuid; m uuid;
  three text[] := array['s08-es', 's08-pt', 's08-en'];
  extras text[] := array['s08-p1', 's08-p2', 's08-p3'];
begin
  perform verify_paf410.onboard('s08-host', 'Maximiliano Alburquerque');
  perform verify_paf410.onboard('s08-es', 'Inmaculada Villaescusa');
  perform verify_paf410.onboard('s08-pt', 'Gumercindo Albuquerque');
  perform verify_paf410.onboard('s08-en', 'Bartholomew Winterbourne');
  perform verify_paf410.onboard('s08-p1', 'Leo Prates');
  perform verify_paf410.onboard('s08-p2', 'Ana Sobral');
  perform verify_paf410.onboard('s08-p3', 'Rui Macedo');
  c := verify_paf410.community('s08-host', 'Horse Chestnut Racket Association of the North',
    three || extras);

  -- One match per card state, the same for the three players.
  m := verify_paf410.publish('s08-host', c, 'Polideportivo Universitario de la Almudena', 2);
  perform verify_paf410.join_match(m, three);
  m := verify_paf410.publish('s08-host', c, 'Complexo Desportivo Municipal das Laranjeiras', 3,
    '{"maximum_registrations":8}');
  perform verify_paf410.join_match(m, extras || three);
  m := verify_paf410.publish('s08-host', c, 'Riverside Indoor Sports and Leisure Centre', 4,
    '{"maximum_registrations":7}');
  perform verify_paf410.join_match(m, extras || three);
  m := verify_paf410.publish('s08-host', c, 'Centro Recreativo Santa Engracia', 5);
  perform verify_paf410.join_match(m, three);
  perform verify_paf410.cancel('s08-host', m);
  m := verify_paf410.publish('s08-host', c, 'Pavilhao Desportivo Nossa Senhora', 6);
  perform verify_paf410.join_match(m, three);
  perform verify_paf410.postpone('s08-host', m);
  perform verify_paf410.publish('s08-host', c, 'Ciudad Deportiva Valdebebas Norte', 7, '{}',
    three);
  -- An open match, for Available.
  perform verify_paf410.publish('s08-host', c, 'Northern Lakeside Community Courts', 8);

  m := verify_paf410.publish('s08-es', c, 'Club Deportivo Los Alamos del Rio Grande', 3);
  perform verify_paf410.join_match(m, array['s08-pt', 's08-en', 's08-p1']);
  perform verify_paf410.played('s08-es', m, array['s08-es', 's08-pt'],
    array['s08-en', 's08-p1'], '3 days');
end $seed$;
