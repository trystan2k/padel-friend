do $seed$
declare c uuid; m uuid;
  extras text[] := array['s09-p1', 's09-p2', 's09-p3'];
  players text[] := array['s09-es', 's09-pt'];
begin
  perform verify_paf410.onboard('s09-host', 'Teresa Molina');
  perform verify_paf410.onboard('s09-es', 'Pilar Ocampo');
  perform verify_paf410.onboard('s09-pt', 'Joana Siqueira');
  perform verify_paf410.onboard('s09-p1', 'Vasco Leite');
  perform verify_paf410.onboard('s09-p2', 'Irene Paz');
  perform verify_paf410.onboard('s09-p3', 'Gil Morais');
  c := verify_paf410.community('s09-host', 'Sycamore Padel', players || extras);
  m := verify_paf410.publish('s09-host', c, 'Sycamore Filling Court', 2,
    '{"maximum_registrations":8}');
  perform verify_paf410.join_match(m, extras || players);
  m := verify_paf410.publish('s09-host', c, 'Sycamore Queue Court', 3,
    '{"maximum_registrations":7}');
  perform verify_paf410.join_match(m, extras || players);
end $seed$;
