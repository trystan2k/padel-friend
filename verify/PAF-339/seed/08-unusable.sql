do $seed$
declare c uuid; v_invitation uuid;
begin
  perform verify_paf339.onboard('s08-outsider', 'Olga Ferrer', 3.4);
  perform verify_paf339.onboard('s08-host', 'Ramon Gil', 4.0);
  perform verify_paf339.community('s08-outsider', 'Outside Base');

  -- An invitation that ran out: no RPC writes one in the past.
  c := verify_paf339.community('s08-host', 'Sable Alder');
  insert into public.community_invitations
      (community_id, invitee_user_id, issued_by, token_hash, created_at, expires_at)
    values (c, verify_paf339.uid('s08-outsider'), verify_paf339.uid('s08-host'),
      encode(sha256(convert_to(gen_random_uuid()::text, 'utf8')), 'hex'),
      now() - interval '9 days', now() - interval '2 days');

  c := verify_paf339.community('s08-host', 'Sable Birch');
  v_invitation := verify_paf339.invite('s08-host', c, 's08-outsider');
  perform verify_paf339.as_user('s08-host');
  perform public.revoke_community_invitation(c, v_invitation);

  -- Used, and the player left since: a member would see the community.
  c := verify_paf339.community('s08-host', 'Sable Cedar');
  perform verify_paf339.invite('s08-host', c, 's08-outsider');
  perform verify_paf339.as_user('s08-outsider');
  perform public.accept_my_community_invitation(c);
  perform verify_paf339.leave('s08-outsider', c);
end $seed$;
