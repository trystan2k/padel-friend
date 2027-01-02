do $seed$
declare c uuid; l uuid;
begin
  perform verify_paf329.onboard('s08-admin', 'Teo Marti', 4.5);
  perform verify_paf329.onboard('s08-member', 'Uma Casas', 3.9);
  perform verify_paf329.onboard('s08-x', 'Vera Olmo', 4.1);
  perform verify_paf329.onboard('s08-a', 'Xavi Romeu', 3.8);
  perform verify_paf329.onboard('s08-c', 'Zoe Batlle', 3.5);
  perform verify_paf329.onboard('s08-d', 'Aina Costa', 3.4);
  perform verify_paf329.onboard('s08-e', 'Biel Dalmau', 3.3);
  perform verify_paf329.onboard('s08-f', 'Cesc Esteve', 3.2);
  perform verify_paf329.onboard('s08-q', 'Duna Falco', 3.8);
  perform verify_paf329.onboard('s08-q1', 'Enric Giro', 3.4);
  perform verify_paf329.onboard('s08-q2', 'Flor Horta', 3.3);
  perform verify_paf329.onboard('s08-q3', 'Gil Izquierdo', 3.2);
  c := verify_paf329.community('s08-admin', 'Falcon Padel', array['s08-member', 's08-x', 's08-a', 's08-c', 's08-d', 's08-e', 's08-f']);
  perform verify_paf329.backdate_members(c);
  l := verify_paf329.league('s08-admin', c, 'Falcon League', 60);
  perform verify_paf329.backdate_league(l, 20);
  perform verify_paf329.result(array['s08-x', 's08-a', 's08-member', 's08-admin'], c, l, 'Falcon Court 1', 8);
  perform verify_paf329.result(array['s08-x', 's08-c', 's08-d', 's08-e'], c, l, 'Falcon Court 2', 6);
  perform verify_paf329.result(array['s08-member', 's08-f', 's08-a', 's08-e'], c, l, 'Falcon Court 3', 4);
  perform verify_paf329.result(array['s08-member', 's08-d', 's08-admin', 's08-c'], c, l, 'Falcon Court 4', 2);
  perform verify_paf329.next_match(array['s08-member', 's08-f', 's08-x', 's08-a'], c, l, 'Falcon Next Court', 5);
  c := verify_paf329.community('s08-q', 'Falcon Nest', array['s08-member', 's08-q1', 's08-q2', 's08-q3']);
  perform verify_paf329.league('s08-q', c, 'Nest League', 60);
end $seed$;
