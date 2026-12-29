do $seed$
declare c uuid; m uuid;
  three text[] := array['s07-p1', 's07-p2', 's07-p3'];
begin
  perform verify_paf410.onboard('s07-player', 'Celia Fontes');
  perform verify_paf410.onboard('s07-p1', 'Marco Aleixo');
  perform verify_paf410.onboard('s07-p2', 'Rita Valadas');
  perform verify_paf410.onboard('s07-p3', 'Nuno Gouveia');
  c := verify_paf410.community('s07-player', 'Linden Padel', three);

  m := verify_paf410.publish('s07-player', c, 'Linden Played Court', 3);
  perform verify_paf410.join_match(m, three);
  perform verify_paf410.played('s07-player', m, array['s07-player', 's07-p1'],
    array['s07-p2', 's07-p3'], '3 days');

  m := verify_paf410.publish('s07-player', c, 'Linden First Court', 2);
  perform verify_paf410.join_match(m, three);
  m := verify_paf410.publish('s07-player', c, 'Linden Second Court', 4,
    '{"event_type":"competitive"}');
  perform verify_paf410.join_match(m, three);
end $seed$;
