do $seed$
declare c uuid;
begin
  perform verify_paf272.onboard('s07-organizer', 'Ana Moreno', 3.7);
  perform verify_paf272.onboard('s07-pedro', 'Pedro Lima', 3.6);
  perform verify_paf272.onboard('s07-player', 'Tomas Roca', 3.8);
  c := verify_paf272.community('s07-organizer', 'Padel & Amigos',
    array['s07-pedro', 's07-player']);
end $seed$;
