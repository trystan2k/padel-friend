do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf272.onboard('s04-organizer', 'Ana Moreno', 3.7);
  perform verify_paf272.onboard('s04-pedro', 'Pedro Lima', 3.6);
  perform verify_paf272.onboard('s04-laura', 'Laura Mendes', 3.4);
  perform verify_paf272.onboard('s04-carlos', 'Carlos Diaz', 4.1);
  perform verify_paf272.onboard('s04-reserve', 'Tomas Roca', 3.8);
  c := verify_paf272.community('s04-organizer', 'Southside Padel',
    array['s04-pedro', 's04-laura', 's04-carlos', 's04-reserve']);
  m := verify_paf272.publish('s04-organizer', c, 'Padel Indoor South', 3,
    '{"court_notes":"Court 3"}');
  perform verify_paf272.join_match(m,
    array['s04-pedro', 's04-laura', 's04-carlos', 's04-reserve']);
end $seed$;
