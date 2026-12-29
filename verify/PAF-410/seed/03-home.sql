do $seed$
declare c uuid; m uuid;
  three text[] := array['s03-p1', 's03-p2', 's03-p3'];
begin
  perform verify_paf410.onboard('s03-host', 'Rosa Meireles');
  perform verify_paf410.onboard('s03-p1', 'Gabi Torrado');
  perform verify_paf410.onboard('s03-p2', 'Saul Peixoto');
  perform verify_paf410.onboard('s03-p3', 'Mia Carvalhal');
  perform verify_paf410.onboard('s03-waiting', 'Elsa Quintela');
  perform verify_paf410.onboard('s03-queued', 'Bento Lage');
  c := verify_paf410.community('s03-host', 'Magnolia Padel',
    three || array['s03-waiting', 's03-queued']);
  m := verify_paf410.publish('s03-host', c, 'Magnolia Filling Court', 4,
    '{"maximum_registrations":8}');
  perform verify_paf410.join_match(m, three || array['s03-waiting']);
  m := verify_paf410.publish('s03-host', c, 'Magnolia Queue Court', 5,
    '{"maximum_registrations":7}');
  perform verify_paf410.join_match(m, three || array['s03-queued']);

  -- The newcomer has a community of their own, so Home's two rows are these two matches. The
  -- queue-only match is the earlier one: only the promotion puts it second.
  perform verify_paf410.onboard('s03-host2', 'Tiago Varela');
  perform verify_paf410.onboard('s03-newcomer', 'Dora Pimentel');
  c := verify_paf410.community('s03-host2', 'Camellia Padel', three || array['s03-newcomer']);
  m := verify_paf410.publish('s03-host2', c, 'Camellia Queue Court', 2,
    '{"maximum_registrations":7}');
  perform verify_paf410.join_match(m, three);
  m := verify_paf410.publish('s03-host2', c, 'Camellia Second Group Court', 3,
    '{"maximum_registrations":8}');
  perform verify_paf410.join_match(m, three);
end $seed$;
