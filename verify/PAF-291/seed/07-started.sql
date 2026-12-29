do $seed$
declare c uuid; c2 uuid; m uuid; l uuid; v uuid; team_a uuid[]; team_b uuid[]; r record;
begin
  perform verify_paf291.onboard('s07-organizer', 'Victor Amat', 3.5);
  perform verify_paf291.onboard('s07-player', 'Berta Solis', 3.5);
  perform verify_paf291.onboard('s07-reserve', 'Oscar Lima', 3.5);
  perform verify_paf291.onboard('s07-p1', 'Miriam Paz', 3.5);
  perform verify_paf291.onboard('s07-p2', 'Ruben Gil', 3.5);
  perform verify_paf291.onboard('s07-p3', 'Aitana Mora', 3.5);
  c := verify_paf291.community('s07-organizer', 'Hazel Padel',
    array['s07-player','s07-reserve','s07-p1','s07-p2','s07-p3']);
  m := verify_paf291.publish('s07-organizer', c, 'Hazel Record Court', 3);
  perform verify_paf291.join_match(m, array['s07-p1','s07-player','s07-p2']);
  perform verify_paf291.close(m, interval '1 day');
  m := verify_paf291.publish('s07-organizer', c, 'Hazel Reserve Court', 4);
  perform verify_paf291.join_match(m, array['s07-p1','s07-p2','s07-p3','s07-reserve']);
  perform verify_paf291.close(m, interval '2 days');
end $seed$;
