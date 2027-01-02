do $seed$
declare c uuid; l uuid;
begin
  perform verify_paf329.onboard('s10-admin', 'Mar Nieto', 4);
  perform verify_paf329.onboard('s10-p1', 'Nil Oliva', 3.8);
  perform verify_paf329.onboard('s10-p2', 'Ona Pla', 3.6);
  perform verify_paf329.onboard('s10-p3', 'Pol Quer', 3.4);
  c := verify_paf329.community('s10-admin', 'Pine Padel', array['s10-p1', 's10-p2', 's10-p3']);
  perform verify_paf329.backdate_members(c);
  l := verify_paf329.league('s10-admin', c, 'Pine Winter', null, 0, 5);
  perform verify_paf329.backdate_league(l, 20);
  perform verify_paf329.result(array['s10-admin', 's10-p1', 's10-p2', 's10-p3'], c, l, 'Pine Court', 3);
  perform verify_paf329.close('s10-admin', l);
  l := verify_paf329.league('s10-admin', c, 'Pine Summer', null);
  perform verify_paf329.close('s10-admin', l);
end $seed$;
