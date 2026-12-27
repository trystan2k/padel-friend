do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf272.onboard('s01-organizer', 'Ana Moreno', 3.7);
  perform verify_paf272.onboard('s01-player', 'Tomas Roca', 3.8);
  perform verify_paf272.onboard('s01-pedro', 'Pedro Lima', 3.6);
  perform verify_paf272.onboard('s01-carlos', 'Carlos Diaz', 4.1);
  c := verify_paf272.community('s01-organizer', 'Northside Padel',
    array['s01-player', 's01-pedro', 's01-carlos']);
  perform verify_paf272.as_user('s01-organizer');
  perform public.create_league(gen_random_uuid(), c, 'Autumn League', 'manual', current_date);
  m := verify_paf272.publish('s01-organizer', c, 'Padel Indoor Madrid', 3,
    jsonb_build_object('event_type', 'competitive', 'competition', 'ranked',
      'league_id', (select id from public.leagues where community_id = c),
      'court_notes', 'Court 3'));
  perform verify_paf272.join_match(m, array['s01-player', 's01-pedro', 's01-carlos']);
end $seed$;
