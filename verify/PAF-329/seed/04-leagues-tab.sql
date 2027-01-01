do $seed$
declare c uuid; l uuid;
begin
  perform verify_paf329.onboard('s04-admin', 'Hugo Lleida', 4.3);
  perform verify_paf329.onboard('s04-member', 'Ines Prats', 3.8);
  perform verify_paf329.onboard('s04-p1', 'Jordi Vives', 3.6);
  perform verify_paf329.onboard('s04-p2', 'Laia Font', 3.4);
  c := verify_paf329.community('s04-admin', 'Summit Padel', array['s04-member', 's04-p1', 's04-p2'], 'public', false);
  perform verify_paf329.backdate_members(c);
  l := verify_paf329.league('s04-admin', c, 'Summit Spring', null);
  perform verify_paf329.backdate_league(l, 40);
  perform verify_paf329.result(array['s04-admin', 's04-p1', 's04-member', 's04-p2'], c, l, 'Summit Spring Court', 20);
  perform verify_paf329.close('s04-admin', l);
  l := verify_paf329.league('s04-admin', c, 'Summit Autumn', 70);
  perform verify_paf329.backdate_league(l, 16);
  perform verify_paf329.result(array['s04-admin', 's04-p1', 's04-member', 's04-p2'], c, l, 'Summit Court 1', 5);
  perform verify_paf329.result(array['s04-admin', 's04-member', 's04-p1', 's04-p2'], c, l, 'Summit Court 2', 2);
  perform verify_paf329.league('s04-admin', c, 'Summit Winter', 90, 30);
  perform verify_paf329.league('s04-admin', c, 'Summit Extra', 60);
end $seed$;
