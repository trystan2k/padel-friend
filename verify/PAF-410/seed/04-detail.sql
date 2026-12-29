do $seed$
declare c uuid; m uuid;
  three text[] := array['s04-p1', 's04-p2', 's04-p3'];
begin
  perform verify_paf410.onboard('s04-organizer', 'Raul Seixas Neto');
  perform verify_paf410.onboard('s04-p1', 'Ada Ventura');
  perform verify_paf410.onboard('s04-p2', 'Enzo Barreto');
  perform verify_paf410.onboard('s04-p3', 'Lara Coutinho');
  perform verify_paf410.onboard('s04-waiting', 'Joel Amorim');
  perform verify_paf410.onboard('s04-queued', 'Sofia Rangel');
  c := verify_paf410.community('s04-organizer', 'Hawthorn Padel',
    three || array['s04-waiting', 's04-queued']);
  m := verify_paf410.publish('s04-organizer', c, 'Hawthorn Filling Court', 2,
    '{"maximum_registrations":8}');
  perform verify_paf410.join_match(m, three || array['s04-waiting']);
  m := verify_paf410.publish('s04-organizer', c, 'Hawthorn Queue Court', 3,
    '{"maximum_registrations":7}');
  perform verify_paf410.join_match(m, three || array['s04-queued']);
end $seed$;
