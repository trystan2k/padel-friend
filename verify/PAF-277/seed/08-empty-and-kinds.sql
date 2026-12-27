do $seed$
declare
  c uuid; o uuid; p uuid; m uuid; v_version bigint; v_attempt uuid;
begin
  -- The new player organizes the only match, so nothing was ever sent to them.
  perform verify_paf277.onboard('s08-new', 'Lia Freitas', 3.5);
  c := verify_paf277.community('s08-new', 'Sunrise Padel', '{}');
  perform verify_paf277.publish('s08-new', c, 'Sunrise First Court', 4,
    '{"id":"27700000-0000-4000-8000-000000000008"}');

  perform verify_paf277.onboard('s08-organizer', 'Artur Sampaio', 3.5);
  perform verify_paf277.onboard('s08-member', 'Joana Prates', 3.5);
  perform verify_paf277.onboard('s08-other', 'Nelson Faria', 3.5);
  c := verify_paf277.community('s08-organizer', 'Cedar Padel', array['s08-member']);

  m := verify_paf277.publish('s08-organizer', c, 'Cedar Cancelled Court', 3,
    '{"id":"27700000-0000-4000-8000-000000000081"}');
  perform verify_paf277.join_match(m, array['s08-member']);
  select version into v_version from public.match_events where id = m;
  perform verify_paf277.as_user('s08-organizer');
  perform public.cancel_match_event(m, 'Court closed.', v_version, gen_random_uuid());

  m := verify_paf277.publish('s08-organizer', c, 'Cedar Changed Court', 4,
    '{"id":"27700000-0000-4000-8000-000000000082"}');
  perform verify_paf277.join_match(m, array['s08-member']);
  select version into v_version from public.match_events where id = m;
  perform verify_paf277.as_user('s08-organizer');
  perform public.edit_match_event(m, v_version, '{"court_notes":"Use the east gate"}',
    gen_random_uuid());

  -- The member asks for a place in a community they do not belong to, and is declined.
  o := verify_paf277.community('s08-other', 'Willow Padel', '{}');
  m := verify_paf277.publish('s08-other', o, 'Willow Declined Court', 5,
    '{"id":"27700000-0000-4000-8000-000000000083"}');
  perform verify_paf277.join_match(m, array['s08-member']);
  select current_attempt_id into v_attempt from public.match_event_registrations
    where match_event_id = m and user_id = verify_paf277.uid('s08-member');
  perform verify_paf277.as_user('s08-other');
  perform public.decide_match_registration(m, v_attempt, 'reject');

  -- A match the member heard about and can no longer read: they left the private community.
  p := verify_paf277.community('s08-other', 'Hidden Garden Padel', '{}', 'private');
  set constraints all immediate;
  alter table public.community_members disable trigger community_member_guard;
  insert into public.community_members(community_id, user_id, role, status, valid_from, activated_at)
    values (p, verify_paf277.uid('s08-member'), 'member', 'active',
      now() - interval '30 days', now() - interval '30 days');
  alter table public.community_members enable trigger community_member_guard;
  set constraints all deferred;
  perform verify_paf277.publish('s08-other', p, 'Secret Garden Court', 6);
  perform verify_paf277.as_user('s08-member');
  perform public.leave_community(p);
end $seed$;
