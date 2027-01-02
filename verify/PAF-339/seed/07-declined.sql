do $seed$
declare c uuid;
begin
  perform verify_paf339.onboard('s07-admin', 'Paula Riera', 4.2);
  perform verify_paf339.onboard('s07-asker', 'Quim Torres', 3.7);
  perform verify_paf339.onboard('s07-leaver', 'Rita Camps', 3.5);
  perform verify_paf339.onboard('s07-host', 'Sergi Nadal', 3.9);
  perform verify_paf339.community('s07-asker', 'Quarry Friends');
  c := verify_paf339.community('s07-admin', 'Quarry Members', p_visibility => 'public',
    p_policy => 'admin_approval', p_requests => array['s07-asker', 's07-leaver']);
  -- Gone before an answer.
  perform verify_paf339.leave('s07-leaver', c);
  c := verify_paf339.community('s07-admin', 'Quarry Guests');
  perform verify_paf339.invite('s07-admin', c, 's07-leaver');
  perform verify_paf339.community('s07-host', 'Quarry Open', p_visibility => 'public');
end $seed$;
