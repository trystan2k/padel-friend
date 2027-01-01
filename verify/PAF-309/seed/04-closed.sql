do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf309.onboard('s04-organizer', 'Raul Ortega', 3.8);
  perform verify_paf309.onboard('s04-p1', 'Ana Molina', 3.7);
  perform verify_paf309.onboard('s04-p2', 'Rafa Gomez', 3.9);
  perform verify_paf309.onboard('s04-answered', 'Mariana Costa', 3.6);
  perform verify_paf309.onboard('s04-requester', 'Beatriz Romero', 3.5);
  c := verify_paf309.community('s04-organizer', 'Copper Padel', array['s04-p1', 's04-p2']);
  m := verify_paf309.publish('s04-organizer', c, 'Copper Court', 3);
  perform verify_paf309.join_match(m, array['s04-p1', 's04-p2', 's04-answered', 's04-requester']);
  perform verify_paf309.approve('s04-organizer', m, 's04-answered');
  perform verify_paf309.close(m);
end $seed$;
