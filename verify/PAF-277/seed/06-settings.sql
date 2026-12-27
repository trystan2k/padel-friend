do $seed$
begin
  perform verify_paf277.onboard('s06-player', 'Vera Lobo', 3.5);
  -- Stored choices that differ from the defaults: community and ranking pushes are off.
  perform public.set_my_notification_preferences(
    false, false, true, true, false, true, true);
end $seed$;
