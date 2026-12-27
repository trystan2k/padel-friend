do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf272.onboard('s05-organizer', 'Tomas Roca', 3.8);
  perform verify_paf272.onboard('s05-ana', 'Ana Moreno', 3.7);
  perform verify_paf272.onboard('s05-pedro', 'Pedro Lima', 3.6);
  perform verify_paf272.onboard('s05-carlos', 'Carlos Diaz', 4.1);
  c := verify_paf272.community('s05-organizer', 'Central Padel',
    array['s05-ana', 's05-pedro', 's05-carlos']);
  m := verify_paf272.publish('s05-organizer', c, 'Padel Arena Central', 3,
    '{"id":"2720a5a5-0000-4000-8000-000000000005"}');
  perform verify_paf272.join_match(m, array['s05-ana', 's05-pedro', 's05-carlos']);
  -- Not the accepted order, so the preselection can only come from the pairs.
  perform verify_paf272.set_pairs('s05-organizer', m,
    array['s05-organizer', 's05-carlos'], array['s05-ana', 's05-pedro']);
  perform verify_paf272.move_to_past(m, interval '3 hours');
end $seed$;
