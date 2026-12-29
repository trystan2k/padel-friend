do $seed$
declare c uuid; c2 uuid; m uuid; l uuid; v uuid; team_a uuid[]; team_b uuid[]; r record;
begin
  perform verify_paf291.onboard('s02-admin', 'Marta Oliva', 3.5);
  perform verify_paf291.onboard('s02-newcomer', 'Teo Barral', 3.5);
  perform verify_paf291.onboard('s02-asker', 'Alma Ruiz', 3.5);
  c := verify_paf291.community('s02-admin', 'Cedar Open Club', '{}', 'public', 'instant');
  c2 := verify_paf291.community('s02-admin', 'Cedar Approval Club', '{}', 'public', 'admin_approval');
  for r in select * from (values (c, 'Cedar Open Court', 'Cedar Open League'),
      (c2, 'Cedar Approval Court', 'Cedar Approval League')) as t(community, venue, league) loop
    perform verify_paf291.as_user('s02-admin');
    l := (public.create_league(gen_random_uuid(), r.community, r.league, 'manual', (now() at time zone 'Europe/Madrid')::date) ->> 'id')::uuid;
    if l is null then
      select id into l from public.leagues where community_id = r.community;
    end if;
    perform verify_paf291.publish('s02-admin', r.community, r.venue, 3, jsonb_build_object(
      'event_type', 'competitive', 'competition', 'ranked', 'league_id', l));
  end loop;
end $seed$;
