do $seed$
declare c uuid; m uuid; l uuid; p uuid;
  a text[] := array['s07-r1', 's07-r2'];
  b text[] := array['s07-player', 's07-partner'];
  -- Everyone but the publisher, who is registered by publishing.
  rest text[] := array['s07-r2', 's07-player', 's07-partner'];
begin
  perform verify_paf284.onboard('s07-r1', 'Nuno Braga');
  perform verify_paf284.onboard('s07-r2', 'Eva Luz');
  perform verify_paf284.onboard('s07-player', 'Sara Pinto');
  perform verify_paf284.onboard('s07-partner', 'Joao Melo');
  perform verify_paf284.onboard('s07-extra', 'Iris Faro');
  c := verify_paf284.community('s07-r1', 'Poplar Padel', rest || array['s07-extra']);
  l := verify_paf284.league('s07-r1', c, 'Poplar League');

  -- Oldest first, so that ratings are applied in playing order.
  m := verify_paf284.publish('s07-r1', c, 'Poplar November Court', 3);
  perform verify_paf284.join_match(m, rest);
  perform verify_paf284.move_to_past(m, '40 days');
  p := verify_paf284.submit('s07-r1', m, a, b, '40 days', '3-6,4-6');
  perform verify_paf284.review('s07-player', p, 'approve');

  -- Five accepted players: the last one never gets a place.
  m := verify_paf284.publish('s07-r1', c, 'Poplar Reserve Court', 3);
  perform verify_paf284.join_match(m, array['s07-r2', 's07-partner', 's07-extra', 's07-player']);
  perform verify_paf284.move_to_past(m, '10 days');
  -- The scheduled cutoff job's own step.
  perform public.process_match_event_registration_cutoff(m);

  m := verify_paf284.publish('s07-r1', c, 'Poplar Cancelled Court', 3);
  perform verify_paf284.join_match(m, rest);
  perform verify_paf284.cancel('s07-r1', m);
  perform verify_paf284.move_to_past(m, '9 days');

  m := verify_paf284.publish('s07-r1', c, 'Poplar Silent Court', 3);
  perform verify_paf284.join_match(m, rest);
  perform verify_paf284.move_to_past(m, '8 days');

  m := verify_paf284.publish('s07-r1', c, 'Poplar Pending Court', 3,
    '{"event_type":"competitive"}');
  perform verify_paf284.join_match(m, rest);
  perform verify_paf284.move_to_past(m, '7 days');
  perform verify_paf284.submit('s07-r1', m, a, b, '7 days', '6-3,6-3');

  m := verify_paf284.publish('s07-r1', c, 'Poplar Disputed Court', 3,
    '{"event_type":"competitive"}');
  perform verify_paf284.join_match(m, rest);
  perform verify_paf284.move_to_past(m, '6 days');
  p := verify_paf284.submit('s07-r1', m, a, b, '6 days', '6-1,6-1');
  perform verify_paf284.review('s07-player', p, 'reject', 'SCORE_INCORRECT');

  m := verify_paf284.publish('s07-r1', c, 'Poplar Short Court', 3);
  perform verify_paf284.join_match(m, rest);
  perform verify_paf284.move_to_past(m, '5 days');
  p := verify_paf284.submit('s07-r1', m, a, b, '5 days', '6-3,3-2*');
  perform verify_paf284.review('s07-player', p, 'approve');

  m := verify_paf284.publish('s07-r1', c, 'Poplar Draw Court', 3,
    '{"event_type":"competitive"}');
  perform verify_paf284.join_match(m, rest);
  perform verify_paf284.move_to_past(m, '4 days');
  p := verify_paf284.submit('s07-r1', m, a, b, '4 days', '6-4,4-6,2-1*');
  perform verify_paf284.review('s07-player', p, 'approve');

  m := verify_paf284.publish('s07-r1', c, 'Poplar Lost Court', 3,
    '{"event_type":"competitive"}');
  perform verify_paf284.join_match(m, rest);
  perform verify_paf284.move_to_past(m, '3 days');
  p := verify_paf284.submit('s07-r1', m, a, b, '3 days', '6-2,6-4');
  perform verify_paf284.review('s07-player', p, 'approve');

  m := verify_paf284.publish('s07-r1', c, 'Poplar Ranked Court', 3,
    jsonb_build_object('event_type', 'competitive', 'competition', 'ranked', 'league_id', l));
  perform verify_paf284.join_match(m, rest);
  perform verify_paf284.move_to_past(m, '2 days');
  p := verify_paf284.submit('s07-r1', m, a, b, '2 days', '4-6,3-6');
  perform verify_paf284.review('s07-player', p, 'approve');

  m := verify_paf284.publish('s07-r1', c, 'Poplar Future Court', 5);
  perform verify_paf284.join_match(m, rest);
  perform verify_paf284.cancel('s07-r1', m);
end $seed$;
