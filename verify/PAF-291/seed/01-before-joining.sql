do $seed$
declare c uuid; c2 uuid; m uuid; l uuid; v uuid; team_a uuid[]; team_b uuid[]; r record;
begin
  perform verify_paf291.onboard('s01-organizer', 'Olga Ferrand', 3.5);
  perform verify_paf291.onboard('s01-p1', 'Bruno Salas', 3);
  perform verify_paf291.onboard('s01-p2', 'Irene Vidal', 4);
  perform verify_paf291.onboard('s01-p3', 'Pablo Soto', 3.5);
  perform verify_paf291.onboard('s01-p4', 'Nora Quiles', 3);
  perform verify_paf291.onboard('s01-p5', 'Hugo Marin', 4);
  perform verify_paf291.onboard('s01-member', 'Lucas Arbe', 3.5);
  c := verify_paf291.community('s01-organizer', 'Alder Padel',
    array['s01-p1','s01-p2','s01-p3','s01-p4','s01-p5','s01-member']);
  perform verify_paf291.as_user('s01-organizer');
  select x.id into v from public.add_community_venue(c, 'Alder Central Court', 'Calle del Aliso 12, Madrid',
    'https://www.google.com/maps/search/Madrid') x;
  m := verify_paf291.publish('s01-organizer', c, 'Alder Central Court', 3, jsonb_build_object(
    'saved_venue_id', v, 'event_type', 'competitive', 'restriction_enabled', true,
    'min_level', 2.5, 'max_level', 5.0, 'price', 8, 'currency', 'EUR', 'court_booked', true,
    'court_notes', 'Court 4, by the café', 'payment_note', 'Pay the organizer at the desk',
    'notes', 'Bring a spare grip'));
  perform verify_paf291.join_match(m, array['s01-p1','s01-p2','s01-p3','s01-p4','s01-p5']);
  perform verify_paf291.as_user('s01-organizer');
  select x.id into v from public.add_community_venue(c, 'Alder Annex', 'Calle del Olmo 3, Madrid',
    'https://www.google.com/maps/search/Madrid') x;
  perform verify_paf291.publish('s01-organizer', c, 'Alder Annex', 4,
    jsonb_build_object('saved_venue_id', v));
  perform verify_paf291.as_user('s01-organizer');
  perform public.edit_community_venue(c, v, '{"name":"Alder Annex Renamed"}');
end $seed$;
