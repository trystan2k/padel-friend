do $seed$
declare c uuid; d uuid; m uuid;
begin
  perform verify_paf284.onboard('s03-host', 'Vera Lobo');
  perform verify_paf284.onboard('s03-host2', 'Caio Prates');
  perform verify_paf284.onboard('s03-member', 'Dario Pena');
  c := verify_paf284.community('s03-host', 'Moss Padel', array['s03-member']);
  d := verify_paf284.community('s03-host2', 'Fern Padel', array['s03-member']);
  m := verify_paf284.publish('s03-host', c, 'Moss Court', 3);
  perform verify_paf284.join_match(m, array['s03-member']);
  m := verify_paf284.publish('s03-host2', d, 'Fern Court', 4, '{"event_type":"competitive"}');
  perform verify_paf284.join_match(m, array['s03-member']);
end $seed$;
