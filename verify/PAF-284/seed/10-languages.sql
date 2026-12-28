do $seed$
declare c uuid; m uuid; p uuid;
begin
  perform verify_paf284.onboard('s10-host', 'Bartholomeu Vasconcelos de Albuquerque Neto');
  perform verify_paf284.onboard('s10-es', 'Maria de los Angeles Fernandez Villaverde');
  perform verify_paf284.onboard('s10-pt', 'Leopoldo Magalhaes Sobrinho');
  perform verify_paf284.onboard('s10-p3', 'Guilhermina Castelo Branco');
  c := verify_paf284.community('s10-host', 'Sycamore Racket Association of the North',
    array['s10-es', 's10-pt', 's10-p3']);

  perform verify_paf284.publish('s10-host', c,
    'Polideportivo Universitario Nuestra Senora de la Almudena', 2,
    '{"event_type":"competitive","price":"12.50","currency":"EUR"}',
    array['s10-es', 's10-pt']);
  m := verify_paf284.publish('s10-host', c,
    'Centro Esportivo Comunitario Professor Aristides Figueiredo', 3,
    '{"event_type":"competitive"}');
  perform verify_paf284.join_match(m, array['s10-es', 's10-pt', 's10-p3']);

  m := verify_paf284.publish('s10-host', c,
    'Complejo Deportivo Municipal Los Alamos del Rio Grande', 3,
    '{"event_type":"competitive"}');
  perform verify_paf284.join_match(m, array['s10-es', 's10-pt', 's10-p3']);
  perform verify_paf284.move_to_past(m, '2 days');
  p := verify_paf284.submit('s10-host', m, array['s10-host', 's10-es'],
    array['s10-pt', 's10-p3'], '2 days', '6-4,3-6,7-5');
  perform verify_paf284.review('s10-pt', p, 'approve');
end $seed$;
