do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s10-admin', 'Eva Robles');
  perform verify_paf300.onboard('s10-p1', 'Hector Casas');
  perform verify_paf300.onboard('s10-p2', 'Maria Solis');
  perform verify_paf300.onboard('s10-p3', 'Ruben Paz');
  perform verify_paf300.onboard('s10-p4', 'Sofia Rey');
  c := verify_paf300.community('s10-admin', 'Juniper Padel',
    array['s10-p1', 's10-p2', 's10-p3', 's10-p4']);
  m := verify_paf300.played(c, 'Juniper Apply Court', array['s10-p1', 's10-p2', 's10-p3', 's10-p4'], '{}', interval '1 day');
  v := verify_paf300.submit('s10-p1', m, array['s10-p1', 's10-p2'], array['s10-p3', 's10-p4']);
  perform verify_paf300.approve('s10-p3', v);
  
  
  m := verify_paf300.played(c, 'Juniper Replace Court', array['s10-p1', 's10-p2', 's10-p3', 's10-p4'], '{}', interval '2 days');
  v := verify_paf300.submit('s10-p1', m, array['s10-p1', 's10-p2'], array['s10-p3', 's10-p4']);
  perform verify_paf300.approve('s10-p3', v);
  
  a := verify_paf300.corrected('s10-p3', 's10-admin', v, array['s10-p1', 's10-p2'], array['s10-p3', 's10-p4'], '3-6 4-6');
  perform verify_paf300.dispute_correction('s10-p1', a);
  
  m := verify_paf300.played(c, 'Juniper Void Court', array['s10-p1', 's10-p2', 's10-p3', 's10-p4'], '{}', interval '3 days');
  v := verify_paf300.submit('s10-p1', m, array['s10-p1', 's10-p2'], array['s10-p3', 's10-p4']);
  perform verify_paf300.approve('s10-p3', v);
  
  a := verify_paf300.corrected('s10-p3', 's10-admin', v, array['s10-p1', 's10-p2'], array['s10-p3', 's10-p4'], '3-6 4-6');
  perform verify_paf300.dispute_correction('s10-p1', a);
end $seed$;
