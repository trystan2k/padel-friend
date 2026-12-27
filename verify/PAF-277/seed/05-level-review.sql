do $seed$
declare v_lowered uuid; v_denied uuid; v_admin uuid;
begin
  perform verify_paf277.onboard('s05-lowered', 'Sergio Pires', 4.0);
  perform verify_paf277.onboard('s05-denied', 'Nuria Campos', 3.5);
  perform verify_paf277.onboard('s05-admin', 'Paula Teles', 3.5);
  -- No RPC grants the platform admin role.
  v_admin := verify_paf277.uid('s05-admin');
  insert into public.platform_admins(user_id) values (v_admin);

  perform verify_paf277.as_user('s05-lowered');
  perform public.submit_level_review_request(gen_random_uuid(), 3.4, 3.6,
    'I have been losing most matches at this level.');
  perform verify_paf277.as_user('s05-denied');
  perform public.submit_level_review_request(gen_random_uuid(), 4.0, 4.2,
    'I think my level should be higher.');
  select id into v_lowered from public.player_level_review_requests
    where owner_id = verify_paf277.uid('s05-lowered');
  select id into v_denied from public.player_level_review_requests
    where owner_id = verify_paf277.uid('s05-denied');

  perform verify_paf277.as_user('s05-admin');
  perform public.resolve_level_review_request(v_lowered, gen_random_uuid(), 'approve',
    'Recent results fit a 3.50 level.', 3.5, public.rating_committed_revision());
  perform public.resolve_level_review_request(v_denied, gen_random_uuid(), 'reject',
    'Not enough competitive results yet.');
end $seed$;
