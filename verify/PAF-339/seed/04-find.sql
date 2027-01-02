do $seed$
declare c uuid; i integer; v_owner text;
begin
  perform verify_paf339.onboard('s04-player', 'Gael Navas', 3.7);
  perform verify_paf339.onboard('s04-host', 'Marina Sanz', 4.0);
  perform verify_paf339.onboard('s04-m1', 'Oscar Pena', 3.5);
  perform verify_paf339.onboard('s04-m2', 'Julia Roca', 3.3);
  perform verify_paf339.onboard('s04-b1', 'Dario Costa', 3.4);
  perform verify_paf339.onboard('s04-b2', 'Elisa Font', 3.4);
  perform verify_paf339.onboard('s04-b3', 'Fabio Mas', 3.4);

  -- 25 more public communities, for a second page. An owner can create three a day, so each one is
  -- moved back in time: no RPC does that.
  for i in 1..25 loop
    v_owner := 's04-b' || (1 + i % 3);
    c := verify_paf339.community(v_owner, 'Norte Court ' || to_char(i, 'FM00'),
      p_visibility => 'public', p_city => 'Puerto Norte');
    update public.communities set created_at = now() - interval '40 days' + make_interval(mins => i)
      where id = c;
  end loop;

  c := verify_paf339.community('s04-m1', 'Norte Former Club', array['s04-player'], 'public',
    p_city => 'Puerto Norte');
  perform verify_paf339.leave('s04-player', c);
  c := verify_paf339.community('s04-m1', 'Norte Archived Club', p_visibility => 'public',
    p_city => 'Puerto Norte');
  -- Archiving has no RPC yet.
  update public.communities set archived_at = now() where id = c;
  perform verify_paf339.community('s04-m1', 'Norte Hidden Club', p_city => 'Puerto Norte');
  c := verify_paf339.community('s04-host', 'Norte Guest Club', array['s04-m1'],
    p_policy => 'admin_approval', p_city => 'Puerto Norte');
  perform verify_paf339.invite('s04-host', c, 's04-player');
  perform verify_paf339.community('s04-host', 'Norte Members Club', array['s04-m1'], 'public',
    'admin_approval', p_city => 'Puerto Norte');
  perform verify_paf339.community('s04-host', 'Norte Open Club', array['s04-m1', 's04-m2'],
    'public', p_city => 'Puerto Norte');
end $seed$;
