do $seed$
begin
  perform verify_paf339.onboard('s11-new', 'Jana Kuhn', 3.3);
  perform verify_paf339.onboard('s11-removed', 'Karim Lopez', 3.6);
  perform verify_paf339.onboard('s11-admin', 'Lola Mir', 4.1);
  perform verify_paf339.community('s11-admin', 'Poplar Court', array['s11-removed']);
  -- The scenario removes the player while the switcher is open.
  perform verify_paf339.community('s11-admin', 'Rowan Court', array['s11-removed']);
  -- The newest community anyone can join, so it is the first suggestion.
  perform verify_paf339.community('s11-admin', 'Poplar Open', p_visibility => 'public');
end $seed$;
