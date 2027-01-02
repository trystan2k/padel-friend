do $seed$
declare c uuid; v_name text;
begin
  perform verify_paf339.onboard('s12-es', 'Maximiliano Alburquerque Etxebarria', 3.8);
  perform verify_paf339.onboard('s12-pt', 'Joaquina Vasconcelos Albuquerque', 4.3);
  perform verify_paf339.onboard('s12-host', 'Guillermina Fernandez de Cordoba', 4.0);
  perform verify_paf339.onboard('s12-p1', 'Bartolome Zubizarreta Carvajal', 3.5);

  -- Many members.
  perform verify_paf339.community('s12-host',
    'Asociación Deportiva y Cultural de Pádel de San Sebastián de los Reyes y Arganda',
    array['s12-es', 's12-pt', 's12-p1'], p_description => 'Padel entre semana y torneos de fin de semana.');
  -- Only the player.
  perform verify_paf339.community('s12-es',
    'Círculo Internacional de Pádel Femenino y Masculino de Villaviciosa de Odón Este');
  perform verify_paf339.community('s12-pt',
    'Clube Recreativo dos Amigos do Padel das Laranjeiras e de Vila Nova de Famalicão');
  c := verify_paf339.community('s12-host',
    'Agrupación de Jugadores de Pádel del Polideportivo Municipal de Navalcarnero Sur',
    p_policy => 'admin_approval');
  perform verify_paf339.invite('s12-host', c, 's12-es');
  perform verify_paf339.invite('s12-host', c, 's12-pt');
  perform verify_paf339.community('s12-host',
    'Peña de Pádel de los Domingos por la Mañana en el Parque Juan Carlos Primero Sur',
    p_visibility => 'public', p_policy => 'admin_approval', p_requests => array['s12-es', 's12-pt']);

  foreach v_name in array (select array_agg(name) from public.communities
      where created_by in (select verify_paf339.uid(n) from unnest(array['s12-es', 's12-pt', 's12-host']) n)) loop
    if char_length(v_name) <> 80 then
      raise exception 'not 80 characters (%): %', char_length(v_name), v_name;
    end if;
  end loop;
end $seed$;
