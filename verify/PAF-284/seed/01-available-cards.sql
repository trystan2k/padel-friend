do $seed$
declare c uuid; n uuid; m uuid; l uuid; z text := verify_paf284.zone();
begin
  perform verify_paf284.onboard('s01-host', 'Teo Barros');
  perform verify_paf284.onboard('s01-member', 'Lia Moreira');
  perform verify_paf284.onboard('s01-p1', 'Rui Prado');
  perform verify_paf284.onboard('s01-p2', 'Nadia Costa');
  perform verify_paf284.onboard('s01-p3', 'Sofia Reis');
  perform verify_paf284.onboard('s01-p4', 'Hugo Salgado');
  perform verify_paf284.onboard('s01-neighbor', 'Ivo Sanches');
  c := verify_paf284.community('s01-host', 'Lantern Padel',
    array['s01-member', 's01-p1', 's01-p2', 's01-p3', 's01-p4'], 'private', z);
  n := verify_paf284.community('s01-neighbor', 'Quayside Open Club', '{}', 'public', z);
  perform verify_paf284.publish('s01-neighbor', n, 'Quayside Public Court', 2,
    '{"maximum_registrations":4}');

  perform verify_paf284.publish('s01-host', c, 'Lantern Today Court', 0,
    '{"event_type":"competitive","restriction_enabled":true,"min_level":3.0,"max_level":4.0,
      "price":"8","currency":"EUR","maximum_registrations":4}');
  m := verify_paf284.publish('s01-host', c, 'Lantern Trio Court', 1,
    '{"maximum_registrations":4}');
  perform verify_paf284.join_match(m, array['s01-p1', 's01-p2']);
  m := verify_paf284.publish('s01-host', c, 'Lantern Full Court', 3,
    '{"maximum_registrations":6}');
  perform verify_paf284.join_match(m, array['s01-p1', 's01-p2', 's01-p3']);
  m := verify_paf284.publish('s01-host', c, 'Lantern Queue Court', 4,
    '{"maximum_registrations":8}');
  perform verify_paf284.join_match(m, array['s01-p1', 's01-p2', 's01-p3', 's01-p4']);
  l := verify_paf284.league('s01-host', c, 'Lantern League');
  perform verify_paf284.publish('s01-host', c, 'Lantern League Court', 5,
    jsonb_build_object('event_type', 'competitive', 'competition', 'ranked', 'league_id', l,
      'maximum_registrations', 4));
  perform verify_paf284.publish('s01-host', c, 'Lantern Gated Court', 6,
    '{"event_type":"competitive","restriction_enabled":true,"min_level":4.5,"max_level":5.5,
      "maximum_registrations":4}');
  m := verify_paf284.publish('s01-host', c, 'Lantern Joined Court', 8,
    '{"maximum_registrations":8}');
  perform verify_paf284.join_match(m, array['s01-member', 's01-p1', 's01-p2']);
end $seed$;
