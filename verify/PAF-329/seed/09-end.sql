do $seed$
declare c uuid; l uuid;
begin
  perform verify_paf329.onboard('s09-admin', 'Hana Ibanez', 4.4);
  perform verify_paf329.onboard('s09-member', 'Ivo Jorda', 3.8);
  perform verify_paf329.onboard('s09-p3', 'Jana Kuhn', 3.7);
  perform verify_paf329.onboard('s09-p4', 'Karim Lopez', 3.4);
  perform verify_paf329.onboard('s09-p5', 'Lola Mir', 3.3);
  c := verify_paf329.community('s09-admin', 'Granite Padel', array['s09-member', 's09-p3', 's09-p4', 's09-p5']);
  perform verify_paf329.backdate_members(c);
  l := verify_paf329.league('s09-admin', c, 'Granite Open', null);
  perform verify_paf329.backdate_league(l, 20);
  perform verify_paf329.result(array['s09-admin', 's09-p3', 's09-member', 's09-p4'], c, l, 'Granite Court 1', 6);
  perform verify_paf329.result(array['s09-admin', 's09-member', 's09-p3', 's09-p4'], c, l, 'Granite Court 2', 4);
  perform verify_paf329.result(array['s09-p3', 's09-p4', 's09-member', 's09-p5'], c, l, 'Granite Waiting Court', 1, false, 2);
end $seed$;
