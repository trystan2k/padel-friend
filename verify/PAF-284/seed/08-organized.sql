do $seed$
declare c uuid; m uuid; p uuid;
  four text[] := array['s08-p1', 's08-p2', 's08-p3', 's08-p4'];
begin
  perform verify_paf284.onboard('s08-organizer', 'Duarte Reis');
  perform verify_paf284.onboard('s08-p1', 'Clara Mota');
  perform verify_paf284.onboard('s08-p2', 'Pablo Serra');
  perform verify_paf284.onboard('s08-p3', 'Irene Vale');
  perform verify_paf284.onboard('s08-p4', 'Daniel Faria');
  c := verify_paf284.community('s08-organizer', 'Alder Padel', four);

  m := verify_paf284.publish('s08-organizer', c, 'Alder Recorded Court', 3);
  perform verify_paf284.leave_roster(m, 's08-organizer');
  perform verify_paf284.join_match(m, four);
  perform verify_paf284.move_to_past(m, '2 days');
  p := verify_paf284.submit('s08-organizer', m, array['s08-p1', 's08-p2'],
    array['s08-p3', 's08-p4'], '2 days', '6-4,6-4');
  perform verify_paf284.review('s08-p1', p, 'approve');
  perform verify_paf284.review('s08-p3', p, 'approve');

  m := verify_paf284.publish('s08-organizer', c, 'Alder Silent Court', 3);
  perform verify_paf284.leave_roster(m, 's08-organizer');
  perform verify_paf284.join_match(m, four);
  perform verify_paf284.move_to_past(m, '1 day');
end $seed$;
