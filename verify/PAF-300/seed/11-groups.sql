do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s11-admin', 'Teresa Blanco');
  perform verify_paf300.onboard('s11-organizer', 'Adrian Montes');
  perform verify_paf300.onboard('s11-p01', 'Beatriz Alonso');
  perform verify_paf300.onboard('s11-p02', 'Daniel Ferrer');
  perform verify_paf300.onboard('s11-p03', 'Emma Cortes');
  perform verify_paf300.onboard('s11-p04', 'Fabio Lozano');
  perform verify_paf300.onboard('s11-p05', 'Gloria Ibanez');
  perform verify_paf300.onboard('s11-p06', 'Hugo Medina');
  perform verify_paf300.onboard('s11-p07', 'Iris Navarro');
  perform verify_paf300.onboard('s11-p08', 'Javier Ortega');
  perform verify_paf300.onboard('s11-p09', 'Karina Pena');
  perform verify_paf300.onboard('s11-p10', 'Leo Quintana');
  perform verify_paf300.onboard('s11-p11', 'Mara Rosado');
  perform verify_paf300.onboard('s11-watcher', 'Olivia Santos');
  c := verify_paf300.community('s11-admin', 'Koa Padel',
    array['s11-organizer', 's11-p01', 's11-p02', 's11-p03', 's11-p04', 's11-p05', 's11-p06', 's11-p07', 's11-p08', 's11-p09', 's11-p10', 's11-p11', 's11-watcher']);
  -- Three groups: waiting for p02, confirmed, disputed; the watcher is left without a group.
  m := verify_paf300.publish('s11-organizer', c, 'Koa Groups Court', 3);
  perform verify_paf300.join_match(m, array['s11-p01', 's11-p02', 's11-p03', 's11-p04', 's11-p05', 's11-p06', 's11-p07', 's11-p08', 's11-p09', 's11-p10', 's11-p11', 's11-watcher']);
  perform verify_paf300.past(m);
  perform verify_paf300.submit('s11-organizer', m, array['s11-organizer', 's11-p01'], array['s11-p02', 's11-p03'], '6-3 6-4', 1);
  v := verify_paf300.submit('s11-organizer', m, array['s11-p04', 's11-p05'], array['s11-p06', 's11-p07'], '6-2 6-2', 2);
  perform verify_paf300.approve('s11-p04', v);
  perform verify_paf300.approve('s11-p06', v);
  v := verify_paf300.submit('s11-organizer', m, array['s11-p08', 's11-p09'], array['s11-p10', 's11-p11'], '7-5 6-4', 3);
  perform verify_paf300.dispute('s11-p10', v, 'SCORE_INCORRECT', 'First set was 7-6');
  -- Two groups: one waiting, one without a result.
  m := verify_paf300.publish('s11-organizer', c, 'Koa Missing Court', 4);
  perform verify_paf300.join_match(m, array['s11-p01', 's11-p02', 's11-p03', 's11-p04', 's11-p05', 's11-p06', 's11-p07']);
  perform verify_paf300.past(m, interval '2 days');
  perform verify_paf300.submit('s11-organizer', m, array['s11-organizer', 's11-p01'], array['s11-p02', 's11-p03'], '6-3 6-4', 1);
  -- Two confirmed groups.
  m := verify_paf300.publish('s11-organizer', c, 'Koa Done Court', 5);
  perform verify_paf300.join_match(m, array['s11-p01', 's11-p02', 's11-p03', 's11-p04', 's11-p05', 's11-p06', 's11-p07']);
  perform verify_paf300.past(m, interval '3 days');
  v := verify_paf300.submit('s11-organizer', m, array['s11-organizer', 's11-p01'], array['s11-p02', 's11-p03'], '6-3 6-4', 1);
  perform verify_paf300.approve('s11-p02', v);
  v := verify_paf300.submit('s11-organizer', m, array['s11-p04', 's11-p05'], array['s11-p06', 's11-p07'], '6-2 6-2', 2);
  perform verify_paf300.approve('s11-p04', v);
  perform verify_paf300.approve('s11-p06', v);
end $seed$;
