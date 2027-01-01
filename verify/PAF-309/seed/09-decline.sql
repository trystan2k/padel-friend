do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf309.onboard('s09-organizer', 'Pedro Luna', 3.6);
  perform verify_paf309.onboard('s09-p1', 'Laura Mendez', 3.4);
  perform verify_paf309.onboard('s09-p2', 'Carlos Duran', 4.1);
  perform verify_paf309.onboard('s09-p3', 'Nuria Gil', 3.6);
  perform verify_paf309.onboard('s09-invitee', 'Tomas Rivera', 3.8);
  perform verify_paf309.onboard('s09-second', 'Miguel Rubio', 3.7);
  c := verify_paf309.community('s09-organizer', 'Onyx Padel',
  array['s09-p1', 's09-p2', 's09-p3', 's09-invitee', 's09-second'], 'private');
  m := verify_paf309.publish('s09-organizer', c, 'Onyx Open Club', 3, '{"event_type":"friendly","restriction_enabled":true,"min_level":3.0,"max_level":4.5}', array['s09-invitee']);
  perform verify_paf309.join_match(m, array['s09-p1', 's09-p2']);
  m := verify_paf309.publish('s09-organizer', c, 'Onyx Private Club', 4, '{"event_type":"friendly","restriction_enabled":true,"min_level":3.0,"max_level":4.5,"visibility":"invite_only"}', array['s09-invitee']);
  m := verify_paf309.publish('s09-organizer', c, 'Onyx Full Club', 5, '{"event_type":"friendly","restriction_enabled":true,"min_level":3.0,"max_level":4.5,"maximum_registrations":4}', array['s09-second']);
  perform verify_paf309.join_match(m, array['s09-p1', 's09-p2', 's09-p3']);
  m := verify_paf309.publish('s09-organizer', c, 'Onyx Expired Club', 6, '{"event_type":"friendly","restriction_enabled":true,"min_level":3.0,"max_level":4.5}', array['s09-second']);
  perform verify_paf309.join_match(m, array['s09-p1', 's09-p2', 's09-p3']);
  perform verify_paf309.close(m);
end $seed$;
