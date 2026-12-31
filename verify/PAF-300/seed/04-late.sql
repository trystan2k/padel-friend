do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s04-admin', 'Olga Nieto');
  perform verify_paf300.onboard('s04-organizer', 'Carmen Ruiz');
  perform verify_paf300.onboard('s04-p1', 'Andres Gil');
  perform verify_paf300.onboard('s04-p2', 'Vera Campos');
  perform verify_paf300.onboard('s04-p3', 'Simon Lara');
  perform verify_paf300.onboard('s04-p4', 'Alba Duran');
  c := verify_paf300.community('s04-admin', 'Dune Padel',
    array['s04-organizer', 's04-p1', 's04-p2', 's04-p3', 's04-p4']);
  m := verify_paf300.publish('s04-organizer', c, 'Dune Late Court', 3);
  perform verify_paf300.join_match(m, array['s04-p1', 's04-p2', 's04-p3', 's04-p4']);
  perform verify_paf300.as_user('s04-organizer');
  perform public.withdraw_match_registration(m, (select current_attempt_id from public.match_event_registrations
    where match_event_id = m and user_id = verify_paf300.uid('s04-organizer')), gen_random_uuid());
  perform verify_paf300.past(m, interval '2 days');
  
  v := verify_paf300.submit('s04-organizer', m, array['s04-p1', 's04-p2'], array['s04-p3', 's04-p4']);
  perform verify_paf300.sent_ago(v, interval '30 hours');
  
  m := verify_paf300.publish('s04-organizer', c, 'Dune Auto Court', 3);
  perform verify_paf300.join_match(m, array['s04-p1', 's04-p2', 's04-p3', 's04-p4']);
  perform verify_paf300.as_user('s04-organizer');
  perform public.withdraw_match_registration(m, (select current_attempt_id from public.match_event_registrations
    where match_event_id = m and user_id = verify_paf300.uid('s04-organizer')), gen_random_uuid());
  perform verify_paf300.past(m, interval '3 days');
  
  v := verify_paf300.submit('s04-organizer', m, array['s04-p1', 's04-p2'], array['s04-p3', 's04-p4']);
  perform verify_paf300.sent_ago(v, interval '49 hours');
  perform public.process_due_match_event_results(25);
end $seed$;
