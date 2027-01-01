do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf309.onboard('s05-organizer', 'Julia Navarro', 3.6);
  perform verify_paf309.onboard('s05-p1', 'Diego Campos', 3.5);
  perform verify_paf309.onboard('s05-first', 'Olga Bravo', 3.4);
  perform verify_paf309.onboard('s05-second', 'Ivan Cruz', 3.7);
  c := verify_paf309.community('s05-organizer', 'Cobalt Padel', array['s05-p1']);
  m := verify_paf309.publish('s05-organizer', c, 'Cobalt Court', 3);
  perform verify_paf309.join_match(m, array['s05-p1', 's05-first', 's05-second']);
end $seed$;
