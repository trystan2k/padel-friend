do $seed$
declare c uuid; m uuid;
  three text[] := array['s06-p1', 's06-p2', 's06-p3'];
begin
  perform verify_paf410.onboard('s06-player', 'Paula Sequeira');
  perform verify_paf410.onboard('s06-p1', 'Andre Vilar');
  perform verify_paf410.onboard('s06-p2', 'Bruna Castelo');
  perform verify_paf410.onboard('s06-p3', 'Diogo Marreiros');
  c := verify_paf410.community('s06-player', 'Rowan Padel', three);
  m := verify_paf410.publish('s06-player', c, 'Rowan Court', 2,
    jsonb_build_object('court_notes',
      'Court 7 on the upper terrace, behind the clubhouse and past the swimming pool: use the side gate on Harbour Lane, ring the bell twice and ask at reception for the floodlight token'));
  perform verify_paf410.join_match(m, three);
end $seed$;
