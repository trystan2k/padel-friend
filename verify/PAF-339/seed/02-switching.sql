do $seed$
declare c uuid;
begin
  perform verify_paf339.onboard('s02-player', 'Lucas Mora', 4.0);
  perform verify_paf339.onboard('s02-host', 'Rosa Quintana', 5.0);
  perform verify_paf339.onboard('s02-p1', 'Samuel Ortiz', 4.5);
  perform verify_paf339.onboard('s02-p2', 'Teresa Lago', 3.0);
  -- Third of three here, first of two there.
  c := verify_paf339.community('s02-host', 'Falcon Bay', array['s02-player', 's02-p1']);
  perform verify_paf339.publish(array['s02-host', 's02-p1'], c, 'Falcon Court', 5);
  c := verify_paf339.community('s02-p2', 'Heron Bay', array['s02-player']);
  perform verify_paf339.publish(array['s02-p2'], c, 'Heron Court', 6);
end $seed$;
