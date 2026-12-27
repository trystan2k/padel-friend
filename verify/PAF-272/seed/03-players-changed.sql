do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf272.onboard('s03-organizer', 'Laura Mendes', 3.4);
  perform verify_paf272.onboard('s03-leaver', 'Pedro Lima', 3.6);
  perform verify_paf272.onboard('s03-ana', 'Ana Moreno', 3.7);
  perform verify_paf272.onboard('s03-carlos', 'Carlos Diaz', 4.1);
  perform verify_paf272.onboard('s03-promoted', 'Marta Vidal', 3.6);
  c := verify_paf272.community('s03-organizer', 'Westside Padel',
    array['s03-leaver', 's03-ana', 's03-carlos', 's03-promoted']);
  m := verify_paf272.publish('s03-organizer', c, 'Padel Norte West', 3);
  perform verify_paf272.join_match(m,
    array['s03-leaver', 's03-ana', 's03-carlos', 's03-promoted']);
  perform verify_paf272.set_pairs('s03-organizer', m,
    array['s03-organizer', 's03-ana'], array['s03-leaver', 's03-carlos']);
end $seed$;
