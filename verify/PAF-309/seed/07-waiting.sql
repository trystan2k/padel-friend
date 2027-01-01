do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf309.onboard('s07-organizer', 'Ines Valle', 3.6);
  perform verify_paf309.onboard('s07-p1', 'Hugo Mendez', 3.5);
  perform verify_paf309.onboard('s07-p2', 'Nuria Gil', 3.6);
  perform verify_paf309.onboard('s07-p3', 'Rafa Gomez', 3.5);
  perform verify_paf309.onboard('s07-requester', 'Tomas Rivera', 3.8);
  c := verify_paf309.community('s07-organizer', 'Ruby Padel', array['s07-p1', 's07-p2', 's07-p3']);
  m := verify_paf309.publish('s07-organizer', c, 'Ruby Open Club', 3, '{"event_type":"friendly","price":"7"}');
  perform verify_paf309.join_match(m, array['s07-p1']);
  m := verify_paf309.publish('s07-organizer', c, 'Ruby Full Club', 4, '{"event_type":"friendly","price":"7","maximum_registrations":6}');
  perform verify_paf309.join_match(m, array['s07-p1', 's07-p2', 's07-p3']);
end $seed$;
