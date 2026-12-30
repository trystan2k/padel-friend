do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s08-admin', 'Rita Salas');
  perform verify_paf300.onboard('s08-organizer', 'Diana Cobo');
  perform verify_paf300.onboard('s08-partner', 'Joel Prieto');
  perform verify_paf300.onboard('s08-opp1', 'Aitor Bravo');
  perform verify_paf300.onboard('s08-opp2', 'Lena Marti');
  c := verify_paf300.community('s08-admin', 'Hazel Padel',
    array['s08-organizer', 's08-partner', 's08-opp1', 's08-opp2']);
  m := verify_paf300.played(c, 'Hazel Correct Court', array['s08-organizer', 's08-partner', 's08-opp1', 's08-opp2']);
  v := verify_paf300.submit('s08-organizer', m, array['s08-organizer', 's08-partner'], array['s08-opp1', 's08-opp2']);
  perform verify_paf300.dispute('s08-opp1', v, 'PLAYERS_INCORRECT', 'Check the pairs');
end $seed$;
