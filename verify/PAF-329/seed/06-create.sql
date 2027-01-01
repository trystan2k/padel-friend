do $seed$
declare c uuid;
begin
  perform verify_paf329.onboard('s06-admin', 'Oriol Puig', 4.1);
  c := verify_paf329.community('s06-admin', 'Orchard Padel', array[]::text[]);
  perform verify_paf329.league('s06-admin', c, 'Orchard Autumn', 70);
end $seed$;
