do $seed$
declare
  c uuid; m uuid; v_proposal uuid; v_base uuid; v_amendment uuid;
  v_teams jsonb;
begin
  perform verify_paf277.onboard('s04-organizer', 'Renato Alves', 3.5);
  perform verify_paf277.onboard('s04-partner', 'Julia Marques', 3.5);
  perform verify_paf277.onboard('s04-viewer', 'Mateo Cruz', 3.5);
  perform verify_paf277.onboard('s04-p4', 'Alba Nunes', 3.5);
  c := verify_paf277.community('s04-organizer', 'Quarry Padel',
    array['s04-partner', 's04-viewer', 's04-p4']);
  m := verify_paf277.played('s04-organizer', c, 'Quarry Court',
    array['s04-organizer', 's04-partner'], array['s04-viewer', 's04-p4'],
    interval '5 hours', array['s04-viewer'], '6-4,6-3');

  -- The correction: requested, resubmitted with three sets and approved by the other pair.
  select p.id, s.current_confirmation_id into v_proposal, v_base
    from public.match_event_result_proposals p
    join public.match_event_result_official_state s on s.proposal_id = p.id
    where p.match_event_id = m;
  perform verify_paf277.as_user('s04-organizer');
  perform public.request_result_amendment(v_proposal, v_base, 'A set was missing.',
    gen_random_uuid());
  select id into v_amendment from public.result_amendment_requests where proposal_id = v_proposal;
  v_teams := verify_paf277.teams(
    array['s04-organizer', 's04-partner'], array['s04-viewer', 's04-p4']);
  perform public.submit_result_amendment_candidate(v_amendment, v_base, v_teams,
    verify_paf277.sets('6-4,3-6,7-5'), verify_paf277.played_local(interval '5 hours'),
    gen_random_uuid(), null, 'Court 1');
  perform verify_paf277.as_user('s04-viewer');
  perform public.review_result_amendment(v_amendment, v_base, 2, 'approve', gen_random_uuid());
  -- A scheduled job applies an approved correction; do its two steps here instead of waiting.
  set constraints all immediate;
  set constraints all deferred;
  perform public.claim_due_result_repairs(1);
  perform public.run_claimed_result_repairs(1);
  if not exists (select 1 from public.match_event_result_proposals
      where id = v_proposal and active_version = 2) then
    raise exception 'the correction was not applied';
  end if;
end $seed$;
