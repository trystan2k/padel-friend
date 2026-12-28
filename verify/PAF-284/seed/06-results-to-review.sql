do $seed$
declare c uuid; m uuid[] := '{}'; v uuid; i integer;
  v_ago interval[] := array['30 hours', '20 hours', '10 hours', '5 hours']::interval[];
  v_score text[] := array['6-1,6-2', '6-3,6-4', '6-4,3-6,7-5', '7-6,6-0'];
begin
  perform verify_paf284.onboard('s06-submitter', 'Rui Alves');
  perform verify_paf284.onboard('s06-viewer', 'Ana Lima');
  perform verify_paf284.onboard('s06-p3', 'Tomas Cruz');
  perform verify_paf284.onboard('s06-p4', 'Bia Sousa');
  c := verify_paf284.community('s06-submitter', 'Aspen Padel',
    array['s06-viewer', 's06-p3', 's06-p4']);
  for i in 1..4 loop
    v := verify_paf284.publish('s06-submitter', c, 'Aspen Court ' || i, 3,
      '{"event_type":"competitive"}');
    perform verify_paf284.join_match(v, array['s06-viewer', 's06-p3', 's06-p4']);
    perform verify_paf284.move_to_past(v, v_ago[i]);
    m := m || v;
  end loop;
  -- Submitted 3, 1, 4, 2: the deadline order differs from the order the matches were played in.
  foreach i in array array[3, 1, 4, 2] loop
    perform verify_paf284.submit('s06-submitter', m[i], array['s06-submitter', 's06-p3'],
      array['s06-viewer', 's06-p4'], v_ago[i], v_score[i]);
  end loop;
end $seed$;
