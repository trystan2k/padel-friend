do $seed$
declare
  c uuid; m uuid;
  v_win jsonb := '[{"position":1,"team_a_games":4,"team_b_games":6,"completed":true},
    {"position":2,"team_a_games":3,"team_b_games":6,"completed":true}]';
  -- 6-4, 4-6 and an unfinished third set: the frame's "6–4, 4–6".
  v_pending jsonb := '[{"position":1,"team_a_games":6,"team_b_games":4,"completed":true},
    {"position":2,"team_a_games":4,"team_b_games":6,"completed":true}]';
begin
  perform verify_paf272.onboard('s08-organizer', 'Pedro Lima', 3.6);
  perform verify_paf272.onboard('s08-reviewer', 'Tomas Roca', 3.8);
  perform verify_paf272.onboard('s08-ana', 'Ana Moreno', 3.7);
  perform verify_paf272.onboard('s08-carlos', 'Carlos Diaz', 4.1);
  perform verify_paf272.onboard('s08-requester', 'Laura Mendes', 3.4);
  c := verify_paf272.community('s08-organizer', 'Riverside Padel',
    array['s08-reviewer', 's08-ana', 's08-carlos']);
  -- The reviewer plays on team B and wins both confirmed results.
  perform verify_paf272.played('s08-organizer', c, 'Riverside Court 1',
    array['s08-organizer', 's08-carlos'], array['s08-reviewer', 's08-ana'],
    interval '5 days', 's08-reviewer', v_win);
  perform verify_paf272.played('s08-organizer', c, 'Riverside Court 2',
    array['s08-organizer', 's08-ana'], array['s08-reviewer', 's08-carlos'],
    interval '3 days', 's08-reviewer', v_win);
  perform verify_paf272.played('s08-organizer', c, 'Riverside Court 3',
    array['s08-organizer', 's08-carlos'], array['s08-reviewer', 's08-ana'],
    interval '3 hours', null, v_pending);
  -- A non-member asks for a place in the organizer's upcoming match.
  m := verify_paf272.publish('s08-organizer', c, 'Riverside Open', 3);
  perform verify_paf272.join_match(m, array['s08-requester']);
end $seed$;
