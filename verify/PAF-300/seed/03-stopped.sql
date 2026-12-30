do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s03-admin', 'Ines Carro');
  perform verify_paf300.onboard('s03-organizer', 'Julia Mora');
  perform verify_paf300.onboard('s03-opp', 'Dario Vega');
  perform verify_paf300.onboard('s03-p3', 'Celia Roman');
  perform verify_paf300.onboard('s03-p4', 'Mateo Sanz');
  c := verify_paf300.community('s03-admin', 'Cedar Padel',
    array['s03-organizer', 's03-opp', 's03-p3', 's03-p4']);
  m := verify_paf300.played(c, 'Cedar Straight Court', array['s03-organizer', 's03-opp', 's03-p3', 's03-p4']);
  m := verify_paf300.played(c, 'Cedar Stopped Court', array['s03-organizer', 's03-opp', 's03-p3', 's03-p4'], '{}', interval '2 days');
end $seed$;
