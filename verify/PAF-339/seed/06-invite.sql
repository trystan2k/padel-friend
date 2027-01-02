do $seed$
declare c uuid;
begin
  perform verify_paf339.onboard('s06-admin', 'Sofia Marin', 4.0);
  perform verify_paf339.onboard('s06-player', 'Tomas Rubio', 3.8);
  perform verify_paf339.onboard('s06-m1', 'Carla Nieto', 3.6);
  perform verify_paf339.onboard('s06-m2', 'Diego Salas', 3.5);
  c := verify_paf339.community('s06-admin', 'Granite Hall', array['s06-m1', 's06-m2'],
    p_policy => 'admin_approval');
  perform verify_paf339.publish(array['s06-admin', 's06-m1'], c, 'Granite Court', 5);
  perform verify_paf339.publish(array['s06-admin', 's06-m1', 's06-m2'], c, 'Granite Annex', 8);
  perform verify_paf339.community('s06-player', 'Home Circle');
  -- The app writes this row itself when the player turns the switch on; there is no RPC.
  insert into public.community_invitee_directory_preferences(user_id)
    values (verify_paf339.uid('s06-player'));
end $seed$;
