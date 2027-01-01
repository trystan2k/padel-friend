do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf309.onboard('s08-organizer', 'Pedro Luna', 3.6);
  perform verify_paf309.onboard('s08-p1', 'Laura Mendez', 3.4);
  perform verify_paf309.onboard('s08-p2', 'Carlos Duran', 4.1);
  perform verify_paf309.onboard('s08-invitee', 'Tomas Rivera', 3.8);
  c := verify_paf309.community('s08-organizer', 'Pearl Padel', array['s08-p1', 's08-p2', 's08-invitee'], 'private');
  m := verify_paf309.publish('s08-organizer', c, 'Pearl Completing Club', 3, '{"event_type":"friendly","restriction_enabled":true,"min_level":3.0,"max_level":4.5}', array['s08-invitee']);
  perform verify_paf309.join_match(m, array['s08-p1', 's08-p2']);
  m := verify_paf309.publish('s08-organizer', c, 'Pearl Filling Club', 4, '{"event_type":"friendly","restriction_enabled":true,"min_level":3.0,"max_level":4.5}', array['s08-invitee']);
  m := verify_paf309.publish('s08-organizer', c, 'Pearl Approval Club', 5,
  '{"event_type":"friendly","restriction_enabled":true,"min_level":3.4,"max_level":3.7}', array['s08-invitee']);
end $seed$;
