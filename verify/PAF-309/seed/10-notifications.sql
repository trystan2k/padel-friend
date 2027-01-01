do $seed$
declare c uuid; m uuid;
begin
  perform verify_paf309.onboard('s10-organizer', 'Clara Vega', 3.6);
  perform verify_paf309.onboard('s10-p1', 'Diego Campos', 3.5);
  perform verify_paf309.onboard('s10-first', 'Mariana Costa', 3.6);
  perform verify_paf309.onboard('s10-second', 'Rafa Gomez', 3.7);
  c := verify_paf309.community('s10-organizer', 'Topaz Padel', array['s10-p1']);
  m := verify_paf309.publish('s10-organizer', c, 'Topaz Court', 3);
  perform verify_paf309.join_match(m, array['s10-p1', 's10-first', 's10-second']);
end $seed$;
