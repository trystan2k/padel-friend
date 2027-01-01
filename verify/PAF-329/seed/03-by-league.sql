do $seed$
declare c uuid; l uuid;
begin
  perform verify_paf329.onboard('s03-admin', 'Clara Sanz', 4.4);
  perform verify_paf329.onboard('s03-member', 'Diego Pardo', 3.7);
  perform verify_paf329.onboard('s03-p1', 'Elena Bosch', 3.9);
  perform verify_paf329.onboard('s03-p2', 'Ferran Mas', 3.5);
  perform verify_paf329.onboard('s03-p3', 'Gala Roig', 3.2);
  c := verify_paf329.community('s03-admin', 'Lagoon Padel', array['s03-member', 's03-p1', 's03-p2', 's03-p3']);
  perform verify_paf329.backdate_members(c);
  l := verify_paf329.league('s03-admin', c, 'Lagoon League', 60);
  perform verify_paf329.backdate_league(l, 20);
  perform verify_paf329.result(array['s03-p1', 's03-p2', 's03-member', 's03-p3'], c, l, 'Lagoon Court 1', 5);
  perform verify_paf329.result(array['s03-member', 's03-p1', 's03-p2', 's03-p3'], c, l, 'Lagoon Court 2', 3);
  perform verify_paf329.next_match(array['s03-member', 's03-p3', 's03-p1', 's03-p2'], c, l, 'Lagoon Next Court', 5);
end $seed$;
