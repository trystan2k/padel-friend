do $seed$
declare c uuid; m uuid;
  three text[] := array['s05-p1', 's05-p2', 's05-p3'];
  waiting text[] := array['s05-wanda', 's05-walter', 's05-wilma'];
begin
  perform verify_paf410.onboard('s05-organizer', 'Olga Brandao');
  perform verify_paf410.onboard('s05-p1', 'Ruy Falcao');
  perform verify_paf410.onboard('s05-p2', 'Nina Esteves');
  perform verify_paf410.onboard('s05-p3', 'Igor Sardinha');
  perform verify_paf410.onboard('s05-wanda', 'Wanda Reis');
  perform verify_paf410.onboard('s05-walter', 'Walter Cunha');
  perform verify_paf410.onboard('s05-wilma', 'Wilma Serra');
  perform verify_paf410.onboard('s05-queued', 'Quim Torres');
  -- Below the level range of the request match: the organizer decides.
  perform verify_paf410.onboard('s05-requester', 'Renata Lobo', 2.0);
  perform verify_paf410.onboard('s05-fourth', 'Fabio Quartel');
  c := verify_paf410.community('s05-organizer', 'Cedar Padel',
    three || waiting || array['s05-queued', 's05-requester', 's05-fourth']);

  m := verify_paf410.publish('s05-organizer', c, 'Cedar Filling Court', 2,
    '{"maximum_registrations":8}');
  perform verify_paf410.join_match(m, three || waiting);
  m := verify_paf410.publish('s05-organizer', c, 'Cedar Queue Court', 3,
    '{"maximum_registrations":7}');
  perform verify_paf410.join_match(m, three || array['s05-queued']);
  m := verify_paf410.publish('s05-organizer', c, 'Cedar Request Court', 4,
    '{"maximum_registrations":8,"restriction_enabled":true,"min_level":3.0,"max_level":4.0}');
  perform verify_paf410.join_match(m, three || array['s05-requester']);
end $seed$;
