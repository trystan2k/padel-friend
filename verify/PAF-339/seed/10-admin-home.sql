do $seed$
begin
  perform verify_paf339.onboard('s10-admin', 'Clara Duran', 3.8);
  perform verify_paf339.onboard('s10-m1', 'Enzo Plana', 3.5);
  perform verify_paf339.onboard('s10-m2', 'Flora Bosch', 3.3);
  perform verify_paf339.onboard('s10-r1', 'Gerard Oliva', 3.2);
  perform verify_paf339.onboard('s10-r2', 'Helena Miro', 3.1);
  perform verify_paf339.onboard('s10-r3', 'Ivan Cobos', 3.0);
  perform verify_paf339.community('s10-admin', 'Cypress Yard', array['s10-m1', 's10-m2'],
    p_policy => 'admin_approval', p_requests => array['s10-r1', 's10-r2', 's10-r3']);
end $seed$;
