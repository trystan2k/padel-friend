do $seed$
begin
  perform verify_paf284.onboard('s09-player', 'Olga Meireles');
  perform verify_paf284.community('s09-player', 'Larch Padel', '{}');
end $seed$;
