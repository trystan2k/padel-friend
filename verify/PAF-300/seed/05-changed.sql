do $seed$
declare c uuid; l uuid; m uuid; v uuid; a uuid;
begin
  perform verify_paf300.onboard('s05-admin', 'Elisa Rios');
  perform verify_paf300.onboard('s05-organizer', 'Victor Pons');
  perform verify_paf300.onboard('s05-opp1', 'Noa Herrera');
  perform verify_paf300.onboard('s05-opp2', 'Gael Ortiz');
  perform verify_paf300.onboard('s05-p4', 'Irene Cano');
  c := verify_paf300.community('s05-admin', 'Elm Padel',
    array['s05-organizer', 's05-opp1', 's05-opp2', 's05-p4']);
  m := verify_paf300.played(c, 'Elm Changed Court', array['s05-organizer', 's05-p4', 's05-opp1', 's05-opp2']);
  perform verify_paf300.submit('s05-organizer', m, array['s05-organizer', 's05-p4'], array['s05-opp1', 's05-opp2']);
  m := verify_paf300.played(c, 'Elm Race Court', array['s05-organizer', 's05-p4', 's05-opp1', 's05-opp2'], '{}', interval '2 days');
end $seed$;
