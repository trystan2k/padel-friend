do $seed$
declare c uuid; l uuid; a uuid;
begin
  perform verify_paf329.onboard('s07-admin', 'Paula Riera', 4.2);
  perform verify_paf329.onboard('s07-member', 'Quim Torres', 3.7);
  perform verify_paf329.onboard('s07-p1', 'Rita Camps', 3.5);
  perform verify_paf329.onboard('s07-p2', 'Sergi Nadal', 3.3);
  c := verify_paf329.community('s07-admin', 'Birch Padel', array['s07-member', 's07-p1', 's07-p2']);
  perform verify_paf329.backdate_members(c);
  l := verify_paf329.league('s07-admin', c, 'Birch Season', 70, 0, 1, 'Autumn play at Birch.');
  perform verify_paf329.backdate_league(l, 10);
  perform verify_paf329.result(array['s07-admin', 's07-member', 's07-p1', 's07-p2'], c, l, 'Birch Court', 3);
  perform verify_paf329.league('s07-admin', c, 'Birch Winter', 90, 30);
  perform verify_paf329.league('s07-admin', c, 'Birch Extra', 60);
  -- A second community whose waiting league has to be started by hand (frame qKvLn).
  c := verify_paf329.community('s07-admin', 'Birch Juniors', array[]::text[]);
  a := verify_paf329.league('s07-admin', c, 'Juniors First', null);
  perform verify_paf329.league('s07-admin', c, 'Juniors Waiting', 60);
  perform verify_paf329.close('s07-admin', a);
end $seed$;
