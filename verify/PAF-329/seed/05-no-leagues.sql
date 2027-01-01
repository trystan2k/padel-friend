do $seed$
declare c uuid;
begin
  perform verify_paf329.onboard('s05-admin', 'Marc Soler', 4);
  perform verify_paf329.onboard('s05-member', 'Noa Vila', 3.5);
  c := verify_paf329.community('s05-admin', 'Meadow Padel', array['s05-member'], 'public', false);
end $seed$;
