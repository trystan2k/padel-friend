do $seed$
declare c uuid; c2 uuid; m uuid; l uuid; v uuid; team_a uuid[]; team_b uuid[]; r record;
begin
  perform verify_paf291.onboard('s09-organizer', 'Sofia Arranz', 3.5);
  perform verify_paf291.onboard('s09-invitee', 'Martin Lozano', 3.5);
  perform verify_paf291.onboard('s09-second', 'Carla Bueno', 3.5);
  perform verify_paf291.onboard('s09-p1', 'Tomas Vera', 3.5);
  perform verify_paf291.onboard('s09-p2', 'Eva Santos', 3.5);
  perform verify_paf291.onboard('s09-p3', 'Leo Garrido', 3.5);
  perform verify_paf291.onboard('s09-outsider', 'Ada Pardo', 3.5);
  c := verify_paf291.community('s09-organizer', 'Juniper Padel',
    array['s09-invitee','s09-second','s09-p1','s09-p2','s09-p3']);
  perform verify_paf291.publish('s09-organizer', c, 'Juniper Invite Court', 3,
    '{"visibility":"invite_only"}', array['s09-invitee']);
  m := verify_paf291.publish('s09-organizer', c, 'Juniper Full Court', 4,
    '{"visibility":"invite_only","maximum_registrations":4}',
    array['s09-p1','s09-p2','s09-p3','s09-second']);
  for r in select i.id, p.name from unnest(array['s09-p1','s09-p2','s09-p3']) p(name)
      join public.match_event_invites i on i.match_event_id = m and i.invitee_user_id = verify_paf291.uid(p.name) loop
    perform verify_paf291.as_user(r.name);
    perform public.respond_match_event_invitation(m, r.id, 'accept');
  end loop;
  m := verify_paf291.publish('s09-organizer', c, 'Juniper Private Court', 5);
  perform verify_paf291.join_match(m, array['s09-p1']);
end $seed$;
