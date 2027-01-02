do $seed$
declare c uuid;
begin
  perform verify_paf339.onboard('s03-player', 'Vera Olmo', 3.9);
  perform verify_paf339.onboard('s03-host', 'Hugo Ferrer', 4.1);
  c := verify_paf339.community('s03-host', 'Kestrel Club', array['s03-player']);
  perform verify_paf339.publish(array['s03-host'], c, 'Kestrel Court', 5);
  c := verify_paf339.community('s03-host', 'Osprey Club', array['s03-player']);
  perform verify_paf339.publish(array['s03-host'], c, 'Osprey Court', 6);
end $seed$;
