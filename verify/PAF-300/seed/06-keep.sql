do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s06-admin', 'Rocio Parra');
  perform verify_paf300.onboard('s06-admin2', 'Bruno Sala');
  perform verify_paf300.onboard('s06-organizer', 'Laia Font');
  perform verify_paf300.onboard('s06-partner', 'Marc Ferri');
  perform verify_paf300.onboard('s06-opp1', 'Pedro Lopez');
  perform verify_paf300.onboard('s06-opp2', 'Luis Arco');
  c := verify_paf300.community('s06-admin', 'Fir Padel',
    array['s06-admin2', 's06-organizer', 's06-partner', 's06-opp1', 's06-opp2']);
  alter table public.community_members disable trigger community_member_guard;
  update public.community_members set role = 'admin'
    where community_id = c and user_id = verify_paf300.uid('s06-admin2');
  set constraints all immediate;
  alter table public.community_members enable trigger community_member_guard;
  set constraints all deferred;
  l := verify_paf300.league('s06-admin', c, 'Autumn League');
  m := verify_paf300.played(c, 'Fir Dispute Court', array['s06-organizer', 's06-partner', 's06-opp1', 's06-opp2'], jsonb_build_object('competition', 'ranked', 'league_id', l));
  perform verify_paf300.submit('s06-organizer', m, array['s06-organizer', 's06-partner'], array['s06-opp1', 's06-opp2'], '6-4 4-6 6-2');
end $seed$;
