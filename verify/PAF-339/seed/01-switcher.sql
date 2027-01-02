do $seed$
declare c uuid;
begin
  perform verify_paf339.onboard('s01-player', 'Nora Valle', 3.8);
  perform verify_paf339.onboard('s01-host', 'Pablo Cid', 4.2);
  perform verify_paf339.onboard('s01-m1', 'Irene Campos', 3.6);
  perform verify_paf339.onboard('s01-m2', 'Mateo Rios', 3.4);
  perform verify_paf339.onboard('s01-r1', 'Alba Soler', 3.2);
  perform verify_paf339.onboard('s01-r2', 'Bruno Vega', 3.1);
  perform verify_paf339.onboard('s01-r3', 'Celia Prat', 3.0);
  perform verify_paf339.community('s01-player', 'Aspen Padel', array['s01-m1', 's01-m2'],
    p_policy => 'admin_approval', p_requests => array['s01-r1', 's01-r2', 's01-r3']);
  perform verify_paf339.community('s01-host', 'Juniper Club',
    array['s01-player', 's01-m1', 's01-m2']);
  c := verify_paf339.community('s01-host', 'Larch House', p_policy => 'admin_approval');
  perform verify_paf339.invite('s01-host', c, 's01-player');
  perform verify_paf339.community('s01-host', 'Maple Courts', p_visibility => 'public',
    p_policy => 'admin_approval', p_requests => array['s01-player']);
end $seed$;
