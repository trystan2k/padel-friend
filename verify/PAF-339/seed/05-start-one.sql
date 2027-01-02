-- The account only: this scenario has no data of its own.
do $seed$
begin
  perform verify_paf339.onboard('s05-player', 'Ines Calvo', 3.5);
end $seed$;
