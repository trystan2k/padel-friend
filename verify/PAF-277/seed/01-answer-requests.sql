do $seed$
declare c uuid; m uuid; i integer;
begin
  perform verify_paf277.onboard('s01-organizer', 'Marta Ferreira', 3.5);
  perform verify_paf277.onboard('s01-nadia', 'Nadia Costa', 3.4);
  perform verify_paf277.onboard('s01-rui', 'Rui Prado', 3.6);
  -- Two publishers: each account may publish only 20 matches a day.
  perform verify_paf277.onboard('s01-host1', 'Sofia Reis', 3.5);
  perform verify_paf277.onboard('s01-host2', 'Hugo Salgado', 3.5);
  c := verify_paf277.community('s01-organizer', 'Harbour Padel',
    array['s01-host1', 's01-host2']);
  m := verify_paf277.publish('s01-organizer', c, 'Harbour Central', 3,
    '{"id":"27700000-0000-4000-8000-000000000001"}');
  -- Neither requester is a member, so both wait for the organizer.
  perform verify_paf277.join_match(m, array['s01-nadia', 's01-rui']);
  -- Newer notices, so both requests sit beyond the first page of the feed.
  for i in 1..13 loop
    perform verify_paf277.publish('s01-host1', c, 'Harbour Side ' || i, 5);
    perform verify_paf277.publish('s01-host2', c, 'Harbour Deck ' || i, 6);
  end loop;
end $seed$;
