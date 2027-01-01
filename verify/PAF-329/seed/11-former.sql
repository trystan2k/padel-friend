do $seed$
declare c uuid; l uuid;
begin
  perform verify_paf329.onboard('s11-admin', 'Roc Sala', 4.2);
  perform verify_paf329.onboard('s11-gone', 'Sara Tena', 3.8);
  perform verify_paf329.onboard('s11-p1', 'Toni Ubach', 3.6);
  perform verify_paf329.onboard('s11-p2', 'Ursula Vall', 3.4);
  c := verify_paf329.community('s11-admin', 'Willow Padel', array['s11-gone', 's11-p1', 's11-p2'], 'private');
  perform verify_paf329.backdate_members(c);
  l := verify_paf329.league('s11-admin', c, 'Willow Spring', null);
  perform verify_paf329.backdate_league(l, 40);
  perform verify_paf329.result(array['s11-gone', 's11-p1', 's11-admin', 's11-p2'], c, l, 'Willow Court 1', 20);
  perform verify_paf329.close('s11-admin', l);
  l := verify_paf329.league('s11-admin', c, 'Willow Autumn', 60);
  perform verify_paf329.backdate_league(l, 16);
  perform verify_paf329.result(array['s11-admin', 's11-p1', 's11-gone', 's11-p2'], c, l, 'Willow Court 2', 3);
  perform verify_paf329.as_user('s11-admin');
  perform public.govern_community_member(c,
    (select id from public.community_members
      where community_id = c and user_id = verify_paf329.uid('s11-gone') and valid_until is null), 'remove');
end $seed$;
