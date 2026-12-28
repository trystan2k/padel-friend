do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf284.onboard('s05-organizer', 'Gil Andrade');
  perform verify_paf284.onboard('s05-invitee', 'Noa Ferraz');
  perform verify_paf284.onboard('s05-p1', 'Ana Vidal');
  perform verify_paf284.onboard('s05-p2', 'Marco Pires');
  perform verify_paf284.onboard('s05-p3', 'Joana Matos');
  c := verify_paf284.community('s05-organizer', 'Birch Padel',
    array['s05-invitee', 's05-p1', 's05-p2', 's05-p3']);

  m := verify_paf284.publish('s05-organizer', c, 'Birch Open Court', 1,
    '{"maximum_registrations":4}', array['s05-invitee']);
  perform verify_paf284.join_match(m, array['s05-p1', 's05-p2']);
  m := verify_paf284.publish('s05-organizer', c, 'Birch Busy Court', 2, '{}',
    array['s05-invitee']);
  perform verify_paf284.join_match(m, array['s05-p1', 's05-p2', 's05-p3']);
  perform verify_paf284.publish('s05-organizer', c, 'Birch Gated Court', 3,
    '{"event_type":"competitive","restriction_enabled":true,"min_level":4.5,"max_level":5.5}',
    array['s05-invitee']);
  perform verify_paf284.publish('s05-organizer', c, 'Birch Decline Court', 4, '{}',
    array['s05-invitee']);
  perform verify_paf284.publish('s05-organizer', c, 'Birch Elsewhere Court', 5, '{}',
    array['s05-invitee']);
end $seed$;
