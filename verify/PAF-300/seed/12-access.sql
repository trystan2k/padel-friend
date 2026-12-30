do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s12-admin', 'Pilar Vives');
  perform verify_paf300.onboard('s12-organizer', 'Samuel Roca');
  perform verify_paf300.onboard('s12-p1', 'Tania Esteve');
  perform verify_paf300.onboard('s12-p2', 'Ulises Franco');
  perform verify_paf300.onboard('s12-p3', 'Valeria Gaspar');
  perform verify_paf300.onboard('s12-p4', 'Xavi Huerta');
  perform verify_paf300.onboard('s12-member', 'Yolanda Izquierdo');
  perform verify_paf300.onboard('s12-otheradmin', 'Zoe Jimenez');
  perform verify_paf300.onboard('s12-outsider', 'Alex Klein');
  c := verify_paf300.community('s12-admin', 'Lime Padel',
    array['s12-organizer', 's12-p1', 's12-p2', 's12-p3', 's12-p4', 's12-member']);
  l := verify_paf300.league('s12-admin', c, 'Autumn League');
  m := verify_paf300.played(c, 'Lime Blocked Court', array['s12-organizer', 's12-p2', 's12-p1', 's12-p4'], jsonb_build_object('competition', 'ranked', 'league_id', l));
  perform verify_paf300.submit('s12-organizer', m, array['s12-organizer', 's12-p2'], array['s12-p1', 's12-p4']);
  m := verify_paf300.played(c, 'Lime Disputed Court', array['s12-organizer', 's12-p2', 's12-p1', 's12-p4'], jsonb_build_object('competition', 'ranked', 'league_id', l), interval '2 days');
  v := verify_paf300.submit('s12-organizer', m, array['s12-organizer', 's12-p2'], array['s12-p1', 's12-p4']);
  perform verify_paf300.dispute('s12-p1', v, 'SCORE_INCORRECT', 'Wrong score');
  c := verify_paf300.community('s12-admin', 'Kiwi Padel',
    array['s12-organizer', 's12-p1', 's12-p2', 's12-p3']);
  update public.communities set visibility = 'public' where id = c;
  m := verify_paf300.played(c, 'Lime Private Court', array['s12-organizer', 's12-p2', 's12-p1', 's12-p3'], '{}', interval '3 days');
  v := verify_paf300.submit('s12-organizer', m, array['s12-organizer', 's12-p2'], array['s12-p1', 's12-p3']);
  perform verify_paf300.approve('s12-p1', v);
  select id into c from public.communities where name = 'Lime Padel';
  -- One player joined only after the Ranked matches were played.
  alter table public.community_members disable trigger community_member_guard;
  update public.community_members set valid_from = now() - interval '1 hour', activated_at = now() - interval '1 hour'
    where community_id = c and user_id = verify_paf300.uid('s12-p4');
  set constraints all immediate;
  alter table public.community_members enable trigger community_member_guard;
  set constraints all deferred;
  perform verify_paf300.community('s12-otheradmin', 'Mango Padel', array[]::text[]);
end $seed$;
