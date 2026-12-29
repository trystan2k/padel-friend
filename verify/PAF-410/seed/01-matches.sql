do $seed$
declare c uuid; m uuid;
  three text[] := array['s01-p1', 's01-p2', 's01-p3'];
begin
  perform verify_paf410.onboard('s01-host', 'Hugo Paiva');
  perform verify_paf410.onboard('s01-p1', 'Lia Moura');
  perform verify_paf410.onboard('s01-p2', 'Caio Brito');
  perform verify_paf410.onboard('s01-p3', 'Vera Antunes');
  perform verify_paf410.onboard('s01-waiting', 'Nadia Freire');
  perform verify_paf410.onboard('s01-queued', 'Otto Ramalho');
  perform verify_paf410.onboard('s01-newcomer', 'Ivo Sampaio');
  c := verify_paf410.community('s01-host', 'Juniper Padel',
    three || array['s01-waiting', 's01-queued', 's01-newcomer']);

  m := verify_paf410.publish('s01-host', c, 'Juniper Filling Court', 2,
    '{"maximum_registrations":8}');
  perform verify_paf410.join_match(m, three || array['s01-waiting']);
  m := verify_paf410.publish('s01-host', c, 'Juniper Queue Court', 3,
    '{"maximum_registrations":7}');
  perform verify_paf410.join_match(m, three || array['s01-queued']);
  m := verify_paf410.publish('s01-host', c, 'Juniper Second Group Court', 4,
    '{"maximum_registrations":8}');
  perform verify_paf410.join_match(m, three);
  m := verify_paf410.publish('s01-host', c, 'Juniper Unlimited Court', 5);
  perform verify_paf410.join_match(m, three);
  m := verify_paf410.publish('s01-host', c, 'Juniper Seven Court', 6,
    '{"maximum_registrations":7}');
  perform verify_paf410.join_match(m, three);
end $seed$;
