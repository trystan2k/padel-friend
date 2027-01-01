do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf309.onboard('s03-organizer', 'Elena Soto', 3.6);
  perform verify_paf309.onboard('s03-requester', 'Bruno Salas', 3.5);
  c := verify_paf309.community('s03-organizer', 'Amber Padel', array[]::text[]);
  m := verify_paf309.publish('s03-organizer', c, 'Amber Court', 3);
  perform verify_paf309.join_match(m, array['s03-requester']);
end $seed$;
