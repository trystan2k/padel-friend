do $seed$
declare c uuid; l uuid;
begin
  perform verify_paf339.onboard('s09-member', 'Uma Casas', 4.0);
  perform verify_paf339.onboard('s09-admin', 'Roc Sala', 4.8);
  perform verify_paf339.onboard('s09-p1', 'Toni Ubach', 3.4);
  perform verify_paf339.onboard('s09-p2', 'Ursula Vall', 3.0);
  perform verify_paf339.onboard('s09-p3', 'Xavi Pons', 2.6);
  c := verify_paf339.community('s09-admin', 'Willow Grove',
    array['s09-member', 's09-p1', 's09-p2', 's09-p3'], p_policy => 'admin_approval',
    p_description => 'After-work padel and weekend games.');
  perform verify_paf339.backdate_members(c);
  l := verify_paf339.league('s09-admin', c, 'Willow Autumn', 20);
  perform verify_paf339.result(array['s09-admin', 's09-p1', 's09-member', 's09-p2'], c, l, 'Willow Past One', 4);
  perform verify_paf339.result(array['s09-member', 's09-p1', 's09-admin', 's09-p2'], c, l, 'Willow Past Two', 2);
  -- Three, so that the Overview lists fewer than it counts.
  perform verify_paf339.publish(array['s09-admin', 's09-p1', 's09-p2'], c, 'Willow Court', 5, l);
  perform verify_paf339.publish(array['s09-p1', 's09-p2'], c, 'Willow Annex', 7);
  perform verify_paf339.publish(array['s09-admin'], c, 'Willow Hall', 9);
end $seed$;
