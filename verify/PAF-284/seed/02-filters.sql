do $seed$
declare c uuid; i integer; z text := verify_paf284.zone();
begin
  perform verify_paf284.onboard('s02-host1', 'Carla Nunes');
  perform verify_paf284.onboard('s02-host2', 'Filipe Rocha');
  perform verify_paf284.onboard('s02-member', 'Mina Torres');
  c := verify_paf284.community('s02-host1', 'Cedar Padel',
    array['s02-host2', 's02-member'], 'private', z);
  -- Two publishers: each account may publish only 20 matches a day. Numbers 3, 10 and 22 are
  -- outside the member's level.
  for i in 1..25 loop
    perform verify_paf284.publish(case when i <= 13 then 's02-host1' else 's02-host2' end, c,
      'Cedar Court ' || lpad(i::text, 2, '0'), i,
      jsonb_build_object('event_type', 'competitive', 'restriction_enabled', true,
        'min_level', case when i in (3, 10, 22) then 4.5 else 3.0 end,
        'max_level', case when i in (3, 10, 22) then 5.5 else 4.0 end));
  end loop;
  perform verify_paf284.publish('s02-host2', c, 'Cedar Friendly Far', 26,
    '{"restriction_enabled":true,"min_level":4.5,"max_level":5.5}');
  perform verify_paf284.publish('s02-host2', c, 'Cedar Today Court', 0,
    '{"restriction_enabled":true,"min_level":3.0,"max_level":4.0}');
end $seed$;
