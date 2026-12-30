do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s07-admin', 'Adela Crespo');
  perform verify_paf300.onboard('s07-organizer', 'Sonia Leal');
  perform verify_paf300.onboard('s07-partner', 'Oscar Mena');
  perform verify_paf300.onboard('s07-opp1', 'Paula Rubio');
  perform verify_paf300.onboard('s07-opp2', 'Enzo Gallo');
  c := verify_paf300.community('s07-admin', 'Gale Padel',
    array['s07-organizer', 's07-partner', 's07-opp1', 's07-opp2']);
  l := verify_paf300.league('s07-admin', c, 'Autumn League');
  m := verify_paf300.played(c, 'Gale Ranked Court', array['s07-organizer', 's07-partner', 's07-opp1', 's07-opp2'], jsonb_build_object('competition', 'ranked', 'league_id', l));
  v := verify_paf300.submit('s07-organizer', m, array['s07-organizer', 's07-partner'], array['s07-opp1', 's07-opp2']);
  perform verify_paf300.dispute('s07-opp1', v, 'MATCH_DID_NOT_HAPPEN', 'We never played it');
  m := verify_paf300.played(c, 'Gale Friendly Court', array['s07-organizer', 's07-partner', 's07-opp1', 's07-opp2'], '{"event_type":"friendly"}', interval '2 days');
  v := verify_paf300.submit('s07-organizer', m, array['s07-organizer', 's07-partner'], array['s07-opp1', 's07-opp2']);
  perform verify_paf300.dispute('s07-opp1', v, 'SCORE_INCORRECT', 'The second set was 7-5');
end $seed$;
