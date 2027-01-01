do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf309.onboard('s06-organizer', 'Marta Rojas', 3.6);
  perform verify_paf309.onboard('s06-member', 'Andres Mora', 3.5);
  perform verify_paf309.onboard('s06-requester', 'Sofia Lara', 3.4);
  perform verify_paf309.onboard('s06-visitor', 'Oscar Prieto', 3.5);
  c := verify_paf309.community('s06-organizer', 'Jade Padel', array['s06-member']);
  m := verify_paf309.publish('s06-organizer', c, 'Jade Asked Court', 3);
  perform verify_paf309.join_match(m, array['s06-member', 's06-requester']);
  m := verify_paf309.publish('s06-organizer', c, 'Jade Quiet Court', 4);
end $seed$;
