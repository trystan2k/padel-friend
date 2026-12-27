do $seed$
declare
  a uuid; b uuid; m uuid;
  v_a_wins jsonb := '[{"position":1,"team_a_games":6,"team_b_games":2,"completed":true},
    {"position":2,"team_a_games":6,"team_b_games":2,"completed":true}]';
begin
  perform verify_paf272.onboard('s10-player', 'Tomas Roca', 3.8);
  perform verify_paf272.onboard('s10-a1', 'Ana Moreno', 3.0);
  perform verify_paf272.onboard('s10-a2', 'Pedro Lima', 3.0);
  perform verify_paf272.onboard('s10-a3', 'Laura Mendes', 3.0);
  perform verify_paf272.onboard('s10-b1', 'Carlos Diaz', 5.5);
  perform verify_paf272.onboard('s10-b2', 'Marta Vidal', 5.5);
  perform verify_paf272.onboard('s10-b3', 'Diego Ruiz', 5.5);
  a := verify_paf272.community('s10-a1', 'Alpha Padel', array['s10-player', 's10-a2', 's10-a3']);
  b := verify_paf272.community('s10-b1', 'Bravo Padel', array['s10-player', 's10-b2', 's10-b3']);
  -- The player wins in Alpha and loses in Bravo.
  perform verify_paf272.played('s10-a1', a, 'Alpha Past Court',
    array['s10-a1', 's10-player'], array['s10-a2', 's10-a3'],
    interval '4 days', 's10-a2', v_a_wins);
  perform verify_paf272.played('s10-b1', b, 'Bravo Past Court',
    array['s10-b1', 's10-b2'], array['s10-player', 's10-b3'],
    interval '2 days', 's10-player', v_a_wins);
  m := verify_paf272.publish('s10-a1', a, 'Alpha Next Court', 3);
  perform verify_paf272.join_match(m, array['s10-player']);
  m := verify_paf272.publish('s10-b1', b, 'Bravo Next Court', 6);
  perform verify_paf272.join_match(m, array['s10-player']);
end $seed$;
