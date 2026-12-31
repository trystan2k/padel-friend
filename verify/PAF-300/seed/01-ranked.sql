do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s01-admin', 'Sara Ocampo');
  perform verify_paf300.onboard('s01-organizer', 'Nuria Valls');
  perform verify_paf300.onboard('s01-partner', 'Ivan Soto');
  perform verify_paf300.onboard('s01-opp1', 'Pablo Reyes');
  perform verify_paf300.onboard('s01-opp2', 'Teo Marin');
  c := verify_paf300.community('s01-admin', 'Alder Padel',
    array['s01-organizer', 's01-partner', 's01-opp1', 's01-opp2']);
  l := verify_paf300.league('s01-admin', c, 'Autumn League');
  m := verify_paf300.publish('s01-organizer', c, 'Alder Ranked Court', 3,
    jsonb_build_object('competition', 'ranked', 'league_id', l) || '{"team_assignment_mode":"PREDEFINED_TEAMS"}');
  perform verify_paf300.join_match(m, array['s01-partner', 's01-opp1', 's01-opp2']);
  perform verify_paf300.as_user('s01-organizer');
  perform public.set_match_event_planned_pairs(m, 1, gen_random_uuid(),
    (select array_agg(r.current_attempt_id) from public.match_event_registrations r
      where r.match_event_id = m and r.user_id in (verify_paf300.uid('s01-organizer'), verify_paf300.uid('s01-partner'))),
    (select array_agg(r.current_attempt_id) from public.match_event_registrations r
      where r.match_event_id = m and r.user_id in (verify_paf300.uid('s01-opp1'), verify_paf300.uid('s01-opp2'))));
  perform verify_paf300.past(m);
end $seed$;
