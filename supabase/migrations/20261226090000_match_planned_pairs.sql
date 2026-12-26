begin;

-- PAF-276: the organizer's planned split of a full group, for PREDEFINED_TEAMS events.
--
-- Group numbers stay derived from the accepted order; only the split inside a group is stored.
-- A stored split is a plan: it never feeds results, ratings, statistics or standings, and every
-- read validates it against the group as it is now.

create table public.match_event_planned_pairs (
  registration_id uuid primary key
    references public.match_event_registrations(id) on delete cascade,
  match_event_id uuid not null references public.match_events(id) on delete cascade,
  attempt_id uuid not null
    references public.match_event_registration_attempts(id) on delete cascade,
  -- One value per saved split, so players of two old groups never form a false 2/2 split.
  pair_set_id uuid not null,
  team text not null check (team in ('team_a', 'team_b')),
  set_by uuid not null references public.participant_identities(id) on delete restrict,
  set_at timestamptz not null default clock_timestamp()
);
create index match_planned_pairs_event on public.match_event_planned_pairs(match_event_id);
alter table public.match_event_planned_pairs enable row level security;
revoke all on public.match_event_planned_pairs from public, anon, authenticated;

-- Privacy: the row follows the registration. Leaving, removal, expiry and account erasure (which
-- ends the registration or re-keys its player) all discard it.
create function public.discard_match_event_planned_pair() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.match_event_planned_pairs where registration_id = old.id;
  return null;
end $$;
create trigger match_planned_pair_discard
  after update of lifecycle, user_id on public.match_event_registrations
  for each row when (new.lifecycle <> 'accepted' or new.user_id is distinct from old.user_id)
  execute function public.discard_match_event_planned_pair();

insert into privacy_internal.erasure_dispositions (table_name, column_name, disposition, note) values
  ('match_event_planned_pairs', 'set_by', 'anchor_rekey', 'organizer who set the planned pairs');
insert into privacy_internal.erasure_fk_registry values
  ('public', 'match_event_planned_pairs', '["set_by"]', 'public', 'participant_identities', '["id"]');
create trigger participant_live_ref_planned_pairs
  before insert or update of set_by on public.match_event_planned_pairs
  for each row execute function public.guard_live_participant_reference('set_by');

-- A split applies only while the group's current four are exactly the four it was saved for.
create function public.match_event_valid_planned_pairs(p_match_event_id uuid)
returns table(registration_id uuid, team text)
language sql stable security definer set search_path = '' as $$
  with members as (
    select q.registration_id, (q.roster_position - 1) / 4 as quartet, r.current_attempt_id
    from public.match_registration_roster(p_match_event_id) q
    join public.match_event_registrations r on r.id = q.registration_id
    join public.match_events e on e.id = r.match_event_id
    where q.participation_status = 'playing' and e.team_assignment_mode = 'PREDEFINED_TEAMS'
  ), planned as (
    select m.registration_id, m.quartet, p.pair_set_id, p.team
    from members m
    join public.match_event_planned_pairs p
      on p.registration_id = m.registration_id and p.attempt_id = m.current_attempt_id
  ), complete as (
    select quartet from planned
    group by quartet
    having count(*) = 4 and count(distinct pair_set_id) = 1
      and count(*) filter (where team = 'team_a') = 2
  )
  select p.registration_id, p.team from planned p join complete c using (quartet);
$$;

alter table public.match_event_audit_log
  drop constraint match_event_audit_log_action_check,
  add constraint match_event_audit_log_action_check
    check (action in ('withdraw', 'remove', 'transfer', 'cancel', 'minor_edit', 'major_edit',
      'reconfirm', 'reconfirmation_excluded', 'reconfirmation_carried', 'result_approved',
      'result_disputed', 'result_corrected', 'result_confirmed', 'player_added', 'player_claimed',
      'result_amendment_requested', 'result_amendment_candidate_submitted',
      'result_amendment_candidate_superseded', 'result_amendment_approved',
      'result_amendment_disputed', 'result_amendment_accepted', 'result_amendment_canceled',
      'result_dispute_upheld', 'result_dispute_replaced', 'result_dispute_voided',
      'result_repair_queued', 'result_repair_claimed', 'result_repair_retried',
      'result_repair_failed', 'result_repair_applied', 'pairs_set', 'pairs_cleared'));

alter table public.match_event_management_commands
  drop constraint match_event_management_commands_action_check,
  add constraint match_event_management_commands_action_check
    check (action in ('withdraw', 'remove', 'transfer', 'cancel', 'edit', 'reconfirm',
      'submit_result', 'review_result', 'correct_result',
      'submit_amendment_candidate', 'review_amendment', 'cancel_amendment', 'resolve_dispute',
      'set_pairs'));

-- Both teams omitted (null) clears the group. Arrays hold the players' current attempt ids.
create function public.set_match_event_planned_pairs(
  p_match_event_id uuid,
  p_group_number integer,
  p_request_id uuid,
  p_team_a uuid[] default null,
  p_team_b uuid[] default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_event public.match_events%rowtype;
  v_command public.match_event_management_commands%rowtype;
  v_clear boolean := p_team_a is null and p_team_b is null;
  v_team_a uuid[];
  v_team_b uuid[];
  v_registrations uuid[];
  v_attempts uuid[];
  v_requested uuid[];
  v_payload jsonb;
  v_before jsonb;
  v_result jsonb;
  v_changed boolean := true;
  v_revision bigint;
  v_now timestamptz;
  v_pair_set uuid := gen_random_uuid();
begin
  perform public.assert_actor_not_provisional();
  if v_actor is null or coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_match_event_id is null or p_request_id is null or p_group_number is null
    or p_group_number < 1 or (p_team_a is null) <> (p_team_b is null) then
    raise exception 'Invalid pairs command' using errcode = '22023';
  end if;
  if not v_clear then
    v_team_a := array(select x from unnest(p_team_a) x order by x);
    v_team_b := array(select x from unnest(p_team_b) x order by x);
    v_requested := array(select distinct x from unnest(v_team_a || v_team_b) x
      where x is not null order by x);
    if cardinality(v_team_a) <> 2 or cardinality(v_team_b) <> 2
      or cardinality(v_requested) <> 4 then
      raise exception 'Invalid pairs split' using errcode = '22023';
    end if;
  end if;
  begin
    v_event := public.lock_match_event_registration(p_match_event_id);
  exception when raise_exception then
    if sqlerrm = 'MATCH_REGISTRATION_EVENT_NOT_FOUND' then
      raise exception 'MATCH_MANAGEMENT_NOT_FOUND' using errcode = 'P0001';
    end if;
    raise;
  end;
  if v_event.created_by <> v_actor then
    raise exception 'Pairs are organizer-only' using errcode = '42501';
  end if;
  v_payload := jsonb_build_object('group_number', p_group_number,
    'team_a', v_team_a, 'team_b', v_team_b);
  select * into v_command from public.match_event_management_commands
    where match_event_id = p_match_event_id and actor_id = v_actor and request_id = p_request_id;
  if found then
    if v_command.action <> 'set_pairs' or v_command.payload <> v_payload then
      raise exception 'MATCH_MANAGEMENT_IDEMPOTENCY_CONFLICT' using errcode = 'P0001';
    end if;
    return v_command.result || jsonb_build_object('replayed', true);
  end if;
  v_now := clock_timestamp();
  if v_event.status = 'cancelled' then
    raise exception 'MATCH_MANAGEMENT_CANCELLED' using errcode = 'P0001';
  end if;
  if v_now >= v_event.starts_at then
    raise exception 'MATCH_MANAGEMENT_STARTED' using errcode = 'P0001';
  end if;
  if v_event.team_assignment_mode <> 'PREDEFINED_TEAMS' then
    raise exception 'Pairs need predefined teams' using errcode = '22023';
  end if;
  select array_agg(q.registration_id), array_agg(r.current_attempt_id order by r.current_attempt_id)
    into v_registrations, v_attempts
    from public.match_registration_roster(p_match_event_id) q
    join public.match_event_registrations r on r.id = q.registration_id
    where q.participation_status = 'playing'
      and (q.roster_position - 1) / 4 + 1 = p_group_number;
  if coalesce(cardinality(v_registrations), 0) <> 4 then
    raise exception 'Pairs need a full group' using errcode = '22023';
  end if;
  if not v_clear and v_requested <> v_attempts then
    raise exception 'MATCH_MANAGEMENT_STALE_ATTEMPT' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_object_agg(t.team, t.attempts), '{}') into v_before from (
    select p.team, jsonb_agg(p.attempt_id order by p.attempt_id) as attempts
    from public.match_event_valid_planned_pairs(p_match_event_id) v
    join public.match_event_planned_pairs p on p.registration_id = v.registration_id
    where v.registration_id = any(v_registrations)
    group by p.team
  ) t;
  delete from public.match_event_planned_pairs where registration_id = any(v_registrations);
  if v_clear then
    v_changed := found;
  else
    insert into public.match_event_planned_pairs(registration_id, match_event_id, attempt_id,
      pair_set_id, team, set_by, set_at)
    select r.id, p_match_event_id, r.current_attempt_id, v_pair_set,
      case when r.current_attempt_id = any(v_team_a) then 'team_a' else 'team_b' end,
      v_actor, v_now
    from public.match_event_registrations r where r.id = any(v_registrations);
  end if;
  select transition_revision into v_revision from public.match_event_registration_state
    where match_event_id = p_match_event_id;
  if v_changed then
    insert into public.match_event_audit_log(match_event_id, community_id, actor_id, action,
      request_id, occurred_at, event_version, transition_revision, before_data, after_data,
      changed_fields)
    values (p_match_event_id, v_event.community_id, v_actor,
      case when v_clear then 'pairs_cleared' else 'pairs_set' end,
      p_request_id, v_now, v_event.version, v_revision, v_before, v_payload,
      array['planned_pairs']);
  end if;
  v_result := jsonb_build_object('event_id', p_match_event_id, 'version', v_event.version,
    'transition_revision', v_revision, 'request_id', p_request_id, 'replayed', false,
    'changed', v_changed);
  insert into public.match_event_management_commands(match_event_id, actor_id, request_id, action,
    payload, result)
  values (p_match_event_id, v_actor, p_request_id, 'set_pairs', v_payload, v_result);
  return v_result;
end $$;

revoke all on function public.discard_match_event_planned_pair(),
  public.match_event_valid_planned_pairs(uuid),
  public.set_match_event_planned_pairs(uuid, integer, uuid, uuid[], uuid[])
  from public, anon, authenticated;
grant execute on function public.set_match_event_planned_pairs(uuid, integer, uuid, uuid[], uuid[])
  to authenticated;

-- Extend the two readers in place, keeping their authorization and projections.
do $patch$
declare
  v_definition text;
  v_patched text;
begin
  v_definition := pg_catalog.pg_get_functiondef('public.list_match_event_registrations(uuid)'::regprocedure);
  v_patched := replace(v_definition, '''accepted_order'', q.accepted_order)',
    '''accepted_order'', q.accepted_order, ''planned_team'', pp.team)');
  v_patched := replace(v_patched, 'left join public.player_profiles p on p.user_id = r.user_id',
    'left join public.match_event_valid_planned_pairs(p_match_event_id) pp on pp.registration_id = q.registration_id
  left join public.player_profiles p on p.user_id = r.user_id');
  if pg_catalog.strpos(v_patched, '''planned_team'', pp.team') = 0
    or pg_catalog.strpos(v_patched, 'match_event_valid_planned_pairs') = 0 then
    raise exception 'Planned pair projection failed: registrations';
  end if;
  execute v_patched;

  -- Organizer only: whether a split was ever saved for the player's current attempt.
  v_definition := pg_catalog.pg_get_functiondef('public.list_match_event_management_participants(uuid)'::regprocedure);
  v_patched := replace(v_definition, '''accepted_order'',r.accepted_order)',
    '''accepted_order'',r.accepted_order,''has_planned_pair'',e.created_by=auth.uid() and exists(
      select 1 from public.match_event_planned_pairs pp
      where pp.registration_id=r.id and pp.attempt_id=r.current_attempt_id))');
  if v_patched = v_definition then
    raise exception 'Planned pair projection failed: management participants';
  end if;
  execute v_patched;
end $patch$;

commit;
