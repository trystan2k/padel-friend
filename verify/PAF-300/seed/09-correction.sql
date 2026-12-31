do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s09-admin', 'Clara Benito');
  perform verify_paf300.onboard('s09-organizer', 'Nico Aguilar');
  perform verify_paf300.onboard('s09-p1', 'Ana Pardo');
  perform verify_paf300.onboard('s09-p2', 'Carlos Vidal');
  perform verify_paf300.onboard('s09-p3', 'Miriam Otero');
  perform verify_paf300.onboard('s09-p4', 'Jorge Lima');
  c := verify_paf300.community('s09-admin', 'Iris Padel',
    array['s09-organizer', 's09-p1', 's09-p2', 's09-p3', 's09-p4']);
  m := verify_paf300.publish('s09-organizer', c, 'Iris Correction Court', 3);
  perform verify_paf300.join_match(m, array['s09-p1', 's09-p2', 's09-p3', 's09-p4']);
  perform verify_paf300.as_user('s09-organizer');
  perform public.withdraw_match_registration(m, (select current_attempt_id from public.match_event_registrations
    where match_event_id = m and user_id = verify_paf300.uid('s09-organizer')), gen_random_uuid());
  perform verify_paf300.past(m, interval '1 day');
  
  v := verify_paf300.submit('s09-organizer', m, array['s09-p1', 's09-p2'], array['s09-p3', 's09-p4'], '6-4 4-6');
  perform verify_paf300.approve('s09-p1', v);
  perform verify_paf300.approve('s09-p3', v);
  
  m := verify_paf300.publish('s09-organizer', c, 'Iris Admin Court', 3);
  perform verify_paf300.join_match(m, array['s09-p1', 's09-p2', 's09-p3', 's09-p4']);
  perform verify_paf300.as_user('s09-organizer');
  perform public.withdraw_match_registration(m, (select current_attempt_id from public.match_event_registrations
    where match_event_id = m and user_id = verify_paf300.uid('s09-organizer')), gen_random_uuid());
  perform verify_paf300.past(m, interval '2 days');
  
  v := verify_paf300.submit('s09-organizer', m, array['s09-p1', 's09-p2'], array['s09-p3', 's09-p4']);
  perform verify_paf300.approve('s09-p1', v);
  perform verify_paf300.approve('s09-p3', v);
end $seed$;
