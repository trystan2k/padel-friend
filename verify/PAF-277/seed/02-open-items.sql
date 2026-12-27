do $seed$
declare c uuid; p uuid; m uuid;
begin
  perform verify_paf277.onboard('s02-organizer', 'Ines Carvalho', 3.5);
  perform verify_paf277.onboard('s02-requester', 'Bruno Leal', 3.4);
  perform verify_paf277.onboard('s02-submitter', 'Teresa Pinto', 3.6);
  perform verify_paf277.onboard('s02-p3', 'Vasco Neves', 3.5);
  perform verify_paf277.onboard('s02-p4', 'Lena Duarte', 3.5);
  c := verify_paf277.community('s02-organizer', 'Orchard Padel',
    array['s02-submitter', 's02-p3', 's02-p4']);
  -- A result the organizer has to review.
  perform verify_paf277.played('s02-submitter', c, 'Orchard Review Court',
    array['s02-submitter', 's02-p3'], array['s02-organizer', 's02-p4'],
    interval '11 hours', '{}', '6-4,6-3');
  -- A place request for the organizer's match.
  m := verify_paf277.publish('s02-organizer', c, 'Orchard Request Court', 3,
    '{"id":"27700000-0000-4000-8000-000000000002"}');
  perform verify_paf277.join_match(m, array['s02-requester']);
  -- An invitation to a private community.
  p := verify_paf277.community('s02-p3', 'Lantern Padel Circle', '{}', 'private');
  perform verify_paf277.as_user('s02-p3');
  perform public.issue_community_invitation(p, verify_paf277.uid('s02-organizer'));
end $seed$;
