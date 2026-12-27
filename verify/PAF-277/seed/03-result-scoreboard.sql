do $seed$
declare c uuid;
begin
  perform verify_paf277.onboard('s03-organizer', 'Olga Meireles', 3.5);
  perform verify_paf277.onboard('s03-viewer', 'Daniel Torres', 3.5);
  perform verify_paf277.onboard('s03-partner', 'Clara Mota', 3.5);
  perform verify_paf277.onboard('s03-rival1', 'Pablo Serra', 3.5);
  perform verify_paf277.onboard('s03-rival2', 'Irene Vale', 3.5);
  c := verify_paf277.community('s03-organizer', 'Meadow Padel',
    array['s03-viewer', 's03-partner', 's03-rival1', 's03-rival2']);
  -- Oldest first; one player of each pair approves, because the recorder does not play.
  perform verify_paf277.played('s03-organizer', c, 'Meadow Won Court',
    array['s03-viewer', 's03-partner'], array['s03-rival1', 's03-rival2'],
    interval '10 hours', array['s03-viewer', 's03-rival1'], '6-4,3-6,6-2',
    p_owner_plays => false);
  perform verify_paf277.played('s03-organizer', c, 'Meadow Lost Court',
    array['s03-viewer', 's03-partner'], array['s03-rival1', 's03-rival2'],
    interval '9 hours', array['s03-viewer', 's03-rival1'], '2-6,4-6',
    p_owner_plays => false);
  perform verify_paf277.played('s03-organizer', c, 'Meadow Draw Court',
    array['s03-viewer', 's03-partner'], array['s03-rival1', 's03-rival2'],
    interval '8 hours', array['s03-viewer', 's03-rival1'], '6-4,4-6,2-1*',
    p_owner_plays => false);
  perform verify_paf277.played('s03-organizer', c, 'Meadow Short Court',
    array['s03-viewer', 's03-partner'], array['s03-rival1', 's03-rival2'],
    interval '7 hours', array['s03-viewer', 's03-rival1'], '6-3,3-2*',
    p_owner_plays => false);
  perform verify_paf277.played('s03-organizer', c, 'Meadow Friendly Court',
    array['s03-viewer', 's03-partner'], array['s03-rival1', 's03-rival2'],
    interval '6 hours', array['s03-viewer', 's03-rival1'], '6-3,6-3', 'friendly',
    p_owner_plays => false);
end $seed$;
