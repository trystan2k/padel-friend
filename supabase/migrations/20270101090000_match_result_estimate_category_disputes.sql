-- PAF-302: level estimate, correction category and dispute notices for community admins.
-- Replaced functions start from their live definitions (pg_get_functiondef).

-- 1. Level estimate.
-- The states of the four players as the rating kernel reads them, including the recorded reliability
-- exception. Shared by the projector's fast path (which locks the rows first) and by the estimate (which
-- does not), so the two cannot drift apart.
create function public.rating_projection_member_states(p_user_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select pg_catalog.jsonb_object_agg(r.user_id::text, pg_catalog.jsonb_build_object(
      'mu', r.mu, 'sigma', r.sigma, 'display_level', r.display_level,
      'reliability_percent', r.reliability_percent,
      'confirmed_competitive_game_groups', r.confirmed_competitive_game_groups,
      'highest_display_level', r.highest_display_level,
      'exception', exists (select 1 from public.player_rating_admin_adjustments a
        where a.user_id = r.user_id and a.reliability_mode <> 'preserve')))
    from public.global_player_ratings r
   where r.user_id = any (p_user_ids);
$function$;
revoke all on function public.rating_projection_member_states(uuid[])
  from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.project_confirmed_rating_group_core(p_proposal_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_control public.player_rating_projection_control%rowtype;
  v_group record; v_existing integer; v_revision bigint; v_member_ids uuid[];
  v_states jsonb; v_loaded integer; v_apply record; v_replay record;
begin
  if (select c.activation_enabled from public.player_rating_projection_control c) then
    perform public.rating_projection_lock_covered();
  else
    perform public.lock_global_rating_projection();
  end if;
  -- Everything below is read after the lock: the stream, ledger and states are current.
  select * into v_control from public.player_rating_projection_control c for update;
  if not found then
    raise exception 'Rating projection control is missing' using errcode = '23514';
  end if;
  if not v_control.activation_enabled then return; end if;
  select * into v_group from public.rating_projection_eligible_groups() g where g.game_group_id = p_proposal_id;
  if not found then return; end if;

  select pg_catalog.count(*) into v_existing from public.player_rating_events e
   where e.game_group_id = p_proposal_id;
  if v_existing > 0 then
    if public.rating_group_ledgered_at(p_proposal_id, null)
      and not exists (select 1 from public.player_rating_events e where e.game_group_id = p_proposal_id
        and not exists (select 1 from public.player_rating_event_calculations c where c.rating_event_id = e.id)) then
      return;
    end if;
    raise exception using errcode = '23514', message = 'RATING_EVIDENCE_INCOMPLETE';
  end if;

  v_revision := v_control.committed_revision + 1;
  if (v_control.last_processed_game_group_id is null
      or (v_group.played_at, v_group.game_group_id)
        > (v_control.last_processed_played_at, v_control.last_processed_game_group_id))
    and not exists (select 1 from public.player_rating_admin_adjustments a
      where (a.boundary_played_at, a.boundary_group_id) >= (v_group.played_at, v_group.game_group_id))
    and not exists (select 1 from public.participant_identities w where w.state = 'withdrawn'
      and w.id::text in (v_group.teams -> 'team_a' ->> 0, v_group.teams -> 'team_a' ->> 1,
        v_group.teams -> 'team_b' ->> 0, v_group.teams -> 'team_b' ->> 1))
    and not exists (select 1 from public.rating_projection_eligible_groups() g
      where g.game_group_id <> p_proposal_id and not public.rating_group_ledgered_at(g.game_group_id, g.confirmation_id)) then
    -- Tail fast path: the four current states already include every earlier group and checkpoint.
    v_member_ids := array[(v_group.teams -> 'team_a' ->> 0)::uuid, (v_group.teams -> 'team_a' ->> 1)::uuid,
      (v_group.teams -> 'team_b' ->> 0)::uuid, (v_group.teams -> 'team_b' ->> 1)::uuid];
    perform 1 from public.global_player_ratings gr where gr.user_id = any (v_member_ids)
      order by gr.user_id for update;
    -- A new statement, so the states are read after the locks.
    v_states := public.rating_projection_member_states(v_member_ids);
    select pg_catalog.count(*) into v_loaded from pg_catalog.jsonb_object_keys(v_states);
    if v_loaded is distinct from 4 then
      raise exception 'Incomplete player state' using errcode = '23514';
    end if;
    select * into v_apply from public.rating_projection_apply_group(
      v_group.game_group_id, v_group.confirmation_id, v_group.match_event_id, v_group.game_group_number,
      v_group.proposal_version, v_group.played_at, v_group.classification, v_group.teams, v_states, v_revision);
    if v_apply.o_new_events <> 4 then
      raise exception using errcode = 'P0001', message = 'RATING_PROJECTION_INCONSISTENT';
    end if;
    perform public.rating_projection_write_states(v_apply.o_states, v_apply.o_meta, v_revision);
    perform public.rating_projection_assert_consistent(v_member_ids);
    update public.player_rating_projection_control set committed_revision = v_revision,
      last_processed_played_at = v_group.played_at, last_processed_game_group_id = v_group.game_group_id
     where singleton;
  else
    -- Late insertion, insertion before a checkpoint (or self-heal): replay the merged stream.
    select * into v_replay from public.rating_projection_replay(v_revision);
    update public.player_rating_projection_control set
      committed_revision = case when v_replay.o_changed then v_revision else committed_revision end,
      last_processed_played_at = v_replay.o_last_played_at, last_processed_game_group_id = v_replay.o_last_group_id
     where singleton;
  end if;
end $function$;

-- The caller's own level change if the result were confirmed now. Writes nothing and locks nothing.
create function public.preview_match_result_level(
  p_match_event_id uuid,
  p_group_number bigint,
  p_teams jsonb,
  p_sets jsonb,
  p_played_local jsonb,
  p_court_label text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_event public.match_events%rowtype;
  v_facts jsonb;
  v_teams jsonb;
  v_classification text;
  v_played_at timestamptz;
  v_members uuid[];
  v_member_keys text[];
  v_states jsonb;
  v_kernel_states jsonb;
  v_exception boolean;
  v_own record;
begin
  perform public.assert_actor_not_provisional();
  if v_actor is null or coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true' then
    raise exception 'MATCH_RESULT_UNAUTHENTICATED' using errcode = '28000';
  end if;
  select * into v_event from public.match_events e where e.id = p_match_event_id;
  if not found then raise exception 'MATCH_RESULT_NOT_FOUND' using errcode = 'P0001'; end if;
  -- Same people as submit_match_event_result, so trying team combinations cannot reveal other levels.
  if v_event.created_by <> v_actor and not public.is_community_admin(v_event.community_id) then
    raise exception 'MATCH_RESULT_FORBIDDEN' using errcode = '42501';
  end if;
  if v_event.status = 'cancelled' then
    raise exception 'MATCH_RESULT_CANCELLED' using errcode = 'P0001';
  end if;
  if p_group_number is null or p_group_number not between 1 and 9007199254740991 then
    raise exception 'MATCH_RESULT_INVALID_REQUEST' using errcode = 'P0001';
  end if;
  begin
    v_facts := public.validate_match_event_result_facts(
      v_event.id, p_group_number, p_teams, p_sets, p_played_local, p_court_label);
  exception when raise_exception then
    if pg_catalog.starts_with(sqlerrm, 'MATCH_RESULT_RANKED_') then
      return jsonb_build_object('status', 'unavailable', 'reason', 'ranked_blocked');
    end if;
    raise;
  end;
  v_teams := v_facts -> 'teams';
  v_classification := v_facts ->> 'classification';
  v_played_at := (v_facts ->> 'played_at_utc')::timestamptz;
  if not public.rating_v1_is_ratable(v_event.event_type::text, v_classification, 'confirmed') then
    return jsonb_build_object('status', 'not_rated');
  end if;
  v_members := array[(v_teams -> 'team_a' ->> 0)::uuid, (v_teams -> 'team_a' ->> 1)::uuid,
    (v_teams -> 'team_b' ->> 0)::uuid, (v_teams -> 'team_b' ->> 1)::uuid];
  v_member_keys := v_members::text[];
  if v_actor <> all (v_members) then
    return jsonb_build_object('status', 'unavailable', 'reason', 'not_player');
  end if;
  if not exists (select 1 from public.player_rating_projection_control c where c.activation_enabled) then
    return jsonb_build_object('status', 'unavailable', 'reason', 'inactive');
  end if;
  v_states := public.rating_projection_member_states(v_members);
  if (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(v_states)) <> 4 then
    return jsonb_build_object('status', 'unavailable', 'reason', 'level_missing');
  end if;
  -- A group that already counted is being corrected: the current states include it.
  if exists (select 1 from public.match_event_result_proposals p
      join public.player_rating_events e on e.game_group_id = p.id
     where p.match_event_id = v_event.id and p.group_number = p_group_number) then
    return jsonb_build_object('status', 'unavailable', 'reason', 'already_rated');
  end if;
  -- Anything that counts after this match makes the server recalculate from the played time, so the
  -- current levels are not the ones this match would start from.
  if exists (select 1 from public.player_rating_events e
        cross join lateral (select k.is_active, k.played_at from public.player_rating_event_sources k
            where k.rating_event_id = e.id order by k.projection_revision desc limit 1) s
       where e.user_id = any (v_members) and s.is_active and s.played_at >= v_played_at)
    or exists (select 1 from public.player_rating_admin_adjustments a
       where a.user_id = any (v_members) and a.boundary_played_at >= v_played_at)
    or exists (select 1 from public.rating_projection_eligible_groups() g
       where ((g.teams -> 'team_a') ?| v_member_keys or (g.teams -> 'team_b') ?| v_member_keys)
         and not public.rating_group_ledgered_at(g.game_group_id, g.confirmation_id)) then
    return jsonb_build_object('status', 'unavailable', 'reason', 'later_match');
  end if;
  -- Same kernel inputs as rating_projection_apply_group builds for a group counted for the first time.
  select pg_catalog.jsonb_object_agg(s.key, s.value - 'exception'),
      pg_catalog.bool_or((s.value ->> 'exception')::boolean)
    into v_kernel_states, v_exception
    from pg_catalog.jsonb_each(v_states) s;
  select g.before_display_level, g.after_display_level into v_own
    from public.rating_v1_calculate_group(
      'app-wide-level', case when v_exception then '1.1.0' else '1.0.0' end, 1,
      jsonb_build_object(
        'classification', v_classification,
        'played_at', pg_catalog.to_char(v_played_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'teams', jsonb_build_object('team_a', v_teams -> 'team_a', 'team_b', v_teams -> 'team_b'),
        'states', v_kernel_states)) g
   where g.user_id = v_actor;
  return jsonb_build_object('status', 'estimated', 'before', v_own.before_display_level,
    'after', v_own.after_display_level,
    'delta', v_own.after_display_level - v_own.before_display_level);
end $function$;
revoke all on function public.preview_match_result_level(uuid, bigint, jsonb, jsonb, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.preview_match_result_level(uuid, bigint, jsonb, jsonb, jsonb, text)
  to authenticated, service_role;

-- 2. Correction category. A fixed code, not text written by a person, so account erasure keeps it.
alter table public.result_amendment_requests
  add column category text
  constraint result_amendment_requests_category_check
    check (category in ('SCORE', 'TEAMS', 'PLAYERS', 'OTHER'));
grant select (category) on public.result_amendment_requests to authenticated;

-- Dropped, not overloaded: two versions would make a call without the category ambiguous. The default
-- keeps an older Worker working.
drop function public.request_result_amendment(uuid, uuid, text, uuid);
CREATE FUNCTION public.request_result_amendment(p_proposal_id uuid, p_expected_confirmation_id uuid, p_reason text, p_command_id uuid, p_category text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := public.result_amendment_actor();
  v_event_id uuid;
  v_event public.match_events%rowtype;
  v_proposal public.match_event_result_proposals%rowtype;
  v_state public.match_event_result_official_state%rowtype;
  v_request public.result_amendment_requests%rowtype;
  v_reason text := btrim(p_reason);
  v_fingerprint text;
  v_base_teams jsonb;
  v_now timestamptz;
  v_open uuid;
begin
  perform public.assert_actor_not_provisional();
  if p_proposal_id is null or p_expected_confirmation_id is null or p_command_id is null
    or v_reason is null or char_length(v_reason) not between 1 and 500 or v_reason ~ '[[:cntrl:]]'
    or p_category not in ('SCORE', 'TEAMS', 'PLAYERS', 'OTHER') then
    raise exception 'RESULT_AMENDMENT_INVALID_REQUEST' using errcode = 'P0001';
  end if;
  select p.match_event_id into v_event_id from public.match_event_result_proposals p
   where p.id = p_proposal_id;
  if not found then raise exception 'RESULT_AMENDMENT_NOT_FOUND' using errcode = 'P0001'; end if;

  v_event := public.lock_match_event_registration(v_event_id);
  select * into v_proposal from public.match_event_result_proposals p
   where p.id = p_proposal_id for update;

  -- A command without a category keeps the fingerprint it had before categories existed.
  v_fingerprint := pg_catalog.md5((jsonb_build_array(p_proposal_id, p_expected_confirmation_id, v_reason)
    || case when p_category is null then '[]'::jsonb else jsonb_build_array(p_category) end)::text);
  select * into v_request from public.result_amendment_requests q
   where q.requester_id = v_actor and q.command_id = p_command_id;
  if found then
    if v_request.fingerprint <> v_fingerprint then
      raise exception 'RESULT_AMENDMENT_IDEMPOTENCY_CONFLICT' using errcode = 'P0001';
    end if;
    return public.result_amendment_receipt(v_request, p_command_id, true);
  end if;

  select * into v_state from public.match_event_result_official_state s
   where s.proposal_id = p_proposal_id for share;
  if not found or v_state.is_void then
    raise exception 'RESULT_AMENDMENT_NOT_CONFIRMED' using errcode = 'P0001';
  end if;
  select v.teams into v_base_teams from public.match_event_result_proposal_versions v
   where v.proposal_id = p_proposal_id and v.version = v_state.current_version;
  if v_actor <> v_event.created_by and not public.is_community_admin(v_event.community_id)
    and not (v_base_teams -> 'team_a' ? v_actor::text or v_base_teams -> 'team_b' ? v_actor::text) then
    raise exception 'RESULT_AMENDMENT_FORBIDDEN' using errcode = '42501';
  end if;
  if v_state.current_confirmation_id <> p_expected_confirmation_id then
    raise exception 'RESULT_AMENDMENT_BASE_CONFLICT' using errcode = 'P0001',
      detail = jsonb_build_object('current_confirmation_id', v_state.current_confirmation_id)::text;
  end if;
  select q.id into v_open from public.result_amendment_requests q
   where q.proposal_id = p_proposal_id
     and q.lifecycle in ('requested', 'proposal_pending', 'disputed', 'approved_pending_repair');
  if found then
    raise exception 'RESULT_AMENDMENT_ALREADY_OPEN' using errcode = 'P0001',
      detail = jsonb_build_object('amendment_id', v_open)::text;
  end if;

  v_now := clock_timestamp();
  insert into public.result_amendment_requests(
    match_event_id, proposal_id, group_number, base_confirmation_id, base_version,
    requester_id, reason, category, command_id, fingerprint, requested_at
  ) values (
    v_event.id, v_proposal.id, v_proposal.group_number, v_state.current_confirmation_id,
    v_state.current_version, v_actor, v_reason, p_category, p_command_id, v_fingerprint, v_now
  ) returning * into v_request;
  perform public.record_result_amendment_event(
    v_request, 'requested', null, 'requested', v_actor, null, null, 
    jsonb_strip_nulls(jsonb_build_object('category', p_category)), p_command_id, v_now);
  return public.result_amendment_receipt(v_request, p_command_id, false);
end $function$;

revoke all on function public.request_result_amendment(uuid, uuid, text, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.request_result_amendment(uuid, uuid, text, uuid, text)
  to authenticated, service_role;
do $versions$ begin
  if (select pg_catalog.count(*) from pg_catalog.pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = 'request_result_amendment') <> 1 then
    raise exception 'request_result_amendment must have exactly one version';
  end if;
end $versions$;

CREATE OR REPLACE FUNCTION public.guard_result_amendment_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if privacy_internal.erasure_active() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Result amendment requests are never deleted' using errcode = '23514';
  end if;
  if (new.id, new.match_event_id, new.proposal_id, new.group_number, new.base_confirmation_id,
      new.base_version, new.requester_id, new.reason, new.category, new.command_id, new.fingerprint, new.requested_at)
    is distinct from (old.id, old.match_event_id, old.proposal_id, old.group_number,
      old.base_confirmation_id, old.base_version, old.requester_id, old.reason, old.category, old.command_id,
      old.fingerprint, old.requested_at) then
    raise exception 'Result amendment request identity is immutable' using errcode = '23514';
  end if;
  if old.lifecycle in ('applied', 'rejected', 'canceled') then
    raise exception 'Terminal result amendment requests are immutable' using errcode = '23514';
  end if;
  if new.lifecycle <> old.lifecycle and not (
    (old.lifecycle = 'requested' and new.lifecycle in ('proposal_pending', 'canceled', 'rejected'))
    or (old.lifecycle = 'proposal_pending'
      and new.lifecycle in ('disputed', 'approved_pending_repair', 'canceled', 'rejected'))
    or (old.lifecycle = 'disputed'
      and new.lifecycle in ('proposal_pending', 'approved_pending_repair', 'canceled', 'rejected'))
    or (old.lifecycle = 'approved_pending_repair' and new.lifecycle = 'applied')
  ) then
    raise exception 'Invalid result amendment lifecycle transition' using errcode = '23514';
  end if;
  if new.candidate_version is distinct from old.candidate_version
    and old.candidate_version is not null and new.candidate_version <= old.candidate_version then
    raise exception 'Result amendment candidates only advance' using errcode = '23514';
  end if;
  if old.lifecycle = 'approved_pending_repair'
    and (new.candidate_version, new.decision_source, new.decision_actor_id, new.decided_at)
      is distinct from (old.candidate_version, old.decision_source, old.decision_actor_id, old.decided_at) then
    raise exception 'Accepted result amendment decisions are immutable' using errcode = '23514';
  end if;
  new.updated_at := pg_catalog.clock_timestamp();
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.result_amendment_dto(r result_amendment_requests, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.match_event_result_proposal_versions%rowtype;
  e public.match_events%rowtype;
  v_candidate jsonb;
  v_team_a integer := 0;
  v_team_b integer := 0;
  v_can_review boolean := false;
  v_can_manage boolean;
  v_now timestamptz := clock_timestamp();
begin
  select * into e from public.match_events x where x.id = r.match_event_id;
  v_can_manage := p_viewer = e.created_by or public.is_community_admin(e.community_id);
  if r.candidate_version is not null then
    select * into v from public.match_event_result_proposal_versions x
     where x.proposal_id = r.proposal_id and x.version = r.candidate_version;
    select
      count(distinct rv.reviewer_user_id) filter (where v.teams -> 'team_a' ? rv.reviewer_user_id::text)::integer,
      count(distinct rv.reviewer_user_id) filter (where v.teams -> 'team_b' ? rv.reviewer_user_id::text)::integer
      into v_team_a, v_team_b
      from public.match_event_result_reviews rv
     where rv.proposal_id = r.proposal_id and rv.proposal_version = v.version
       and rv.decision = 'approve' and rv.reviewer_user_id <> v.submitted_by;
    v_can_review := r.lifecycle = 'proposal_pending' and v_now < v.review_deadline_at
      and p_viewer <> v.submitted_by
      and (v.teams -> 'team_a' ? p_viewer::text or v.teams -> 'team_b' ? p_viewer::text);
    v_candidate := jsonb_build_object(
      'version', v.version,
      'submitted_by', privacy_internal.participant_ref(v.submitted_by, r.proposal_id),
      'submitted_at', v.submitted_at,
      'review_deadline_at', v.review_deadline_at,
      'teams', privacy_internal.participant_json_ref(v.teams, r.proposal_id),
      'sets', v.sets,
      'classification', v.classification,
      'played_at_utc', v.played_at_utc,
      'played_at_local', to_char(v.played_at_local, 'YYYY-MM-DD HH24:MI:SS'),
      'played_at_offset_seconds', v.played_at_offset_seconds,
      'court_label', v.court_label,
      'team_a_approval_count', v_team_a,
      'team_b_approval_count', v_team_b,
      'required_team_coverage_count', case
        when v.teams -> 'team_a' ? v.submitted_by::text or v.teams -> 'team_b' ? v.submitted_by::text then 1
        else 2 end,
      'received_team_coverage_count', case
        when v.teams -> 'team_a' ? v.submitted_by::text then least(v_team_b, 1)
        when v.teams -> 'team_b' ? v.submitted_by::text then least(v_team_a, 1)
        else (case when v_team_a > 0 then 1 else 0 end) + (case when v_team_b > 0 then 1 else 0 end) end,
      'caller_decision', (
        select rv.decision from public.match_event_result_reviews rv
         where rv.proposal_id = r.proposal_id and rv.proposal_version = v.version
           and rv.reviewer_user_id = p_viewer
         order by rv.decided_at desc, rv.id desc limit 1),
      'dispute_evidence', case when r.lifecycle = 'disputed' then (
        select jsonb_build_object('rejector_id', privacy_internal.participant_ref(rv.reviewer_user_id, r.proposal_id), 'reason_code', rv.reason_code,
          'reason_note', rv.reason_note, 'decided_at', rv.decided_at)
          from public.match_event_result_reviews rv
         where rv.proposal_id = r.proposal_id and rv.proposal_version = v.version
           and rv.decision = 'reject'
         order by rv.decided_at desc, rv.id desc limit 1) end);
  end if;
  return jsonb_build_object(
    'amendment_id', r.id,
    'event_id', r.match_event_id,
    'proposal_id', r.proposal_id,
    'group_number', r.group_number,
    'lifecycle', r.lifecycle,
    'base_confirmation_id', r.base_confirmation_id,
    'base_version', r.base_version,
    'official_confirmation_id', (
      select s.current_confirmation_id from public.match_event_result_official_state s
       where s.proposal_id = r.proposal_id),
    'requester_id', privacy_internal.participant_ref(r.requester_id, r.proposal_id),
    'reason', r.reason,
    'category', r.category,
    'requested_at', r.requested_at,
    'candidate', v_candidate,
    'decision', case when r.decision_source is null then null else jsonb_build_object(
      'source', r.decision_source, 'actor_id', privacy_internal.participant_ref(r.decision_actor_id, r.proposal_id),
      'decided_at', r.decided_at, 'note', r.decision_note) end,
    'pending_application', r.lifecycle = 'approved_pending_repair',
    'repair_job_id', r.repair_job_id,
    'repair', (select public.result_repair_job_dto(j) from public.result_repair_jobs j
      where j.id = r.repair_job_id),
    'resolution', (select public.result_dispute_resolution_dto(x)
      from public.result_dispute_resolutions x where x.amendment_id = r.id),
    'can_resolve', public.is_community_admin(e.community_id)
      and r.lifecycle in ('proposal_pending', 'disputed'),
    'can_submit_candidate', v_can_manage and r.lifecycle in ('requested', 'proposal_pending', 'disputed'),
    'can_approve', v_can_review and not exists (
      select 1 from public.match_event_result_reviews rv
       where rv.proposal_id = r.proposal_id and rv.proposal_version = r.candidate_version
         and rv.reviewer_user_id = p_viewer and rv.decision = 'approve')
      and case
        when v.teams -> 'team_a' ? v.submitted_by::text then v.teams -> 'team_b' ? p_viewer::text
        when v.teams -> 'team_b' ? v.submitted_by::text then v.teams -> 'team_a' ? p_viewer::text
        else true end,
    'can_reject', v_can_review,
    'can_cancel', (v_can_manage or p_viewer = r.requester_id)
      and r.lifecycle in ('requested', 'proposal_pending', 'disputed'));
end $function$;

CREATE OR REPLACE FUNCTION public.record_result_amendment_event(p_amendment result_amendment_requests, p_event_type text, p_from text, p_to text, p_actor uuid, p_candidate_version bigint, p_source text, p_data jsonb, p_command_id uuid, p_now timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_event public.match_events%rowtype;
  v_revision bigint;
  v_action text;
begin
  insert into public.result_amendment_events(
    amendment_id, event_type, from_lifecycle, to_lifecycle, actor_id, candidate_version,
    decision_source, data, command_id, occurred_at
  ) values (
    p_amendment.id, p_event_type, p_from, p_to, p_actor, p_candidate_version,
    p_source, coalesce(p_data, '{}'::jsonb), p_command_id, p_now);

  select * into v_event from public.match_events e where e.id = p_amendment.match_event_id;
  select s.transition_revision into v_revision
    from public.match_event_registration_state s where s.match_event_id = p_amendment.match_event_id;
  if v_revision is null then
    raise exception 'RESULT_AMENDMENT_REGISTRATION_STATE_MISSING' using errcode = '23514';
  end if;
  v_action := case p_event_type
    when 'upheld' then 'result_dispute_upheld'
    when 'replaced' then 'result_dispute_replaced'
    when 'voided' then 'result_dispute_voided'
    when 'repair_queued' then 'result_repair_queued'
    when 'applied' then 'result_repair_applied'
    else 'result_amendment_' || case p_event_type
      when 'requested' then 'requested'
      when 'candidate_submitted' then 'candidate_submitted'
      when 'candidate_superseded' then 'candidate_superseded'
      when 'approved' then 'approved'
      when 'disputed' then 'disputed'
      when 'accepted' then 'accepted'
      else 'canceled' end
    end;
  insert into public.match_event_audit_log(
    match_event_id, community_id, actor_id, action, reason, request_id, occurred_at,
    event_version, transition_revision, before_data, after_data, changed_fields
  ) values (
    v_event.id, v_event.community_id, p_actor, v_action,
    case when p_event_type = 'requested' then p_amendment.reason
      when p_event_type = 'disputed' then p_data ->> 'reason_code'
      when p_event_type in ('upheld', 'replaced', 'voided') then p_data ->> 'justification' end,
    p_command_id, p_now, coalesce(p_candidate_version, p_amendment.base_version), v_revision,
    jsonb_build_object('amendment_id', p_amendment.id, 'proposal_id', p_amendment.proposal_id,
      'group_number', p_amendment.group_number, 'lifecycle', p_from,
      'base_confirmation_id', p_amendment.base_confirmation_id),
    jsonb_strip_nulls(jsonb_build_object('amendment_id', p_amendment.id,
      'proposal_id', p_amendment.proposal_id, 'group_number', p_amendment.group_number,
      'lifecycle', p_to, 'base_confirmation_id', p_amendment.base_confirmation_id,
      'candidate_version', p_candidate_version, 'source', p_source,
      'category', p_data ->> 'category',
      'resolution_id', p_data ->> 'resolution_id', 'repair_job_id', p_data ->> 'repair_job_id',
      'repair_kind', p_data ->> 'kind',
      'old_standings_version', p_data -> 'old_standings_version',
      'new_standings_version', p_data -> 'new_standings_version',
      'old_official_revision', p_data -> 'old_official_revision',
      'new_official_revision', p_data -> 'new_official_revision',
      'rating_revision', p_data -> 'rating_revision',
      'old_statistics_revision', p_data -> 'old_statistics_revision',
      'new_statistics_revision', p_data -> 'new_statistics_revision')),
    array['amendment', 'lifecycle']);
  perform public.notify_result_amendment_event(p_amendment, p_event_type, p_actor, p_candidate_version);
end $function$;

-- 3. Community admins hear about a disputed first result.
CREATE OR REPLACE FUNCTION public.notify_match_result_lifecycle(p_proposal_id uuid, p_proposal_version bigint, p_event_key text, p_kind text, p_confirmation_id uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_event_id uuid;
  v_community_id uuid;
  v_creator_id uuid;
  v_teams jsonb;
  v_recipient uuid;
  v_count integer := 0;
begin
  select p.match_event_id, e.community_id, e.created_by, version.teams
    into v_event_id, v_community_id, v_creator_id, v_teams
    from public.match_event_result_proposals p
    join public.match_events e on e.id = p.match_event_id
    join public.match_event_result_proposal_versions version
      on version.proposal_id = p.id and version.version = p_proposal_version
   where p.id = p_proposal_id;
  if not found then
    raise exception 'RESULT_NOTIFICATION_VERSION_UNAVAILABLE' using errcode = '23503';
  end if;

  for v_recipient in
    select recipients.user_id from (
      select pg_catalog.jsonb_array_elements_text(v_teams -> 'team_a')::uuid as user_id
      union
      select pg_catalog.jsonb_array_elements_text(v_teams -> 'team_b')::uuid
      union
      select v_creator_id
      union
      -- A community admin decides a disputed first result. A disputed correction has a candidate row
      -- and keeps its recipients.
      select m.user_id from public.community_members m
       where p_kind = 'result_disputed'
         and not exists (select 1 from public.result_amendment_candidates c
           where c.proposal_id = p_proposal_id and c.version = p_proposal_version)
         and m.community_id = v_community_id and m.status = 'active' and m.role = 'admin'
         and m.valid_from <= pg_catalog.clock_timestamp()
         and (m.valid_until is null or m.valid_until > pg_catalog.clock_timestamp())
    ) recipients
  loop
    perform public.persist_match_result_notification(
      v_recipient, p_event_key, p_kind, v_event_id, v_community_id,
      p_proposal_id, p_proposal_version, p_confirmation_id
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end $function$;

drop function public.get_my_result_notification_contexts(uuid[]);
CREATE FUNCTION public.get_my_result_notification_contexts(p_notification_ids uuid[])
 RETURNS TABLE(notification_id uuid, notification_kind text, match_event_id uuid, community_id uuid, proposal_id uuid, proposal_version bigint, group_number bigint, proposal_status text, current_version bigint, current_status text, is_current boolean, classification text, winner_sets integer, loser_sets integer, score text, submitted_by_name text, review_deadline_at timestamp with time zone, venue text, starts_at timestamp with time zone, timezone text, entry_ready boolean, sets jsonb, team_a jsonb, team_b jsonb, caller_side text, level_before numeric, level_after numeric, rating_pending boolean, auto_confirmed boolean, caller_can_settle boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor_id uuid := auth.uid();
begin perform public.assert_actor_not_provisional();
  if v_actor_id is null or coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if coalesce(cardinality(p_notification_ids), 0) > 50 then
    raise exception 'Page too large' using errcode = '22023';
  end if;

  return query
  select n.id, n.kind, e.id, e.community_id, p.id, link.proposal_version,
         p.group_number,
         case when p.active_version = link.proposal_version then p.status else 'superseded' end,
         p.active_version, p.status, p.active_version = link.proposal_version,
         version.classification,
         case
           when version.classification = 'team_a' then set_totals.team_a_sets
           when version.classification = 'team_b' then set_totals.team_b_sets
           else null::integer
         end,
         case
           when version.classification = 'team_a' then set_totals.team_b_sets
           when version.classification = 'team_b' then set_totals.team_a_sets
           else null::integer
         end,
         (select pg_catalog.string_agg(
            (set_row.value ->> 'team_a_games') || '–' || (set_row.value ->> 'team_b_games'),
            ', ' order by set_row.ordinality
          ) from pg_catalog.jsonb_array_elements(version.sets)
              with ordinality as set_row(value, ordinality)),
         submitter.display_name, version.review_deadline_at,
         e.venue_name, e.starts_at, e.timezone, false,
         version.sets,
         (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'display_name', profile.display_name,
             'is_self', player.value = v_actor_id::text) order by player.ordinality)
           from pg_catalog.jsonb_array_elements_text(version.teams -> 'team_a')
             with ordinality as player(value, ordinality)
           left join public.player_profiles profile on profile.user_id = player.value::uuid),
         (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'display_name', profile.display_name,
             'is_self', player.value = v_actor_id::text) order by player.ordinality)
           from pg_catalog.jsonb_array_elements_text(version.teams -> 'team_b')
             with ordinality as player(value, ordinality)
           left join public.player_profiles profile on profile.user_id = player.value::uuid),
         caller.side, level.before_level, level.after_level,
         coalesce(n.kind = 'result_confirmed' and e.event_type = 'competitive'
           and version.classification <> 'incomplete' and caller.side is not null
           and official.ratable_eligible and level.after_level is null
           and exists (select 1 from public.global_player_ratings g where g.user_id = v_actor_id), false),
         coalesce(official.source = 'AUTO_48H', false),
         -- A disputed first result that this admin can still decide.
         n.kind = 'result_disputed' and p.active_version = link.proposal_version
           and p.status = 'disputed'
           and not exists (select 1 from public.result_amendment_candidates c
             where c.proposal_id = p.id and c.version = link.proposal_version)
           and not exists (select 1 from public.result_dispute_resolutions x
             where x.proposal_id = p.id and x.candidate_version = link.proposal_version)
           and public.is_community_admin(e.community_id)
    from public.notifications n
    join public.notification_result_links link on link.notification_id = n.id
    join public.match_event_result_proposals p on p.id = link.proposal_id
    join public.match_events e on e.id = p.match_event_id
      and e.id = link.match_event_id
      and e.id = n.target_id
      and e.community_id is not distinct from n.community_id
    join public.match_event_result_proposal_versions version
      on version.proposal_id = link.proposal_id
     and version.version = link.proposal_version
    left join public.player_profiles submitter on submitter.user_id = version.submitted_by
    -- Stored classification and these counts share the immutable sets facts;
    -- count completed set wins using classify_match_result_sets' predicate.
    left join lateral (
      select
        (count(*) filter (where (set_row.value ->> 'completed')::boolean
          and (set_row.value ->> 'team_a_games')::integer
            > (set_row.value ->> 'team_b_games')::integer))::integer as team_a_sets,
        (count(*) filter (where (set_row.value ->> 'completed')::boolean
          and (set_row.value ->> 'team_b_games')::integer
            > (set_row.value ->> 'team_a_games')::integer))::integer as team_b_sets
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(version.sets) = 'array'
          then version.sets else '[]'::jsonb end
      ) as set_row(value)
    ) set_totals on true
    cross join lateral (
      select case when version.teams -> 'team_a' ? v_actor_id::text then 'team_a'
        when version.teams -> 'team_b' ? v_actor_id::text then 'team_b' end as side
    ) caller
    -- Present only while the official result is the linked version.
    left join lateral (
      select c.ratable_eligible, c.source
        from public.match_event_result_official_state o
        join public.match_event_result_confirmations c on c.id = o.current_confirmation_id
       where o.proposal_id = p.id and not o.is_void and o.current_version = link.proposal_version
         and (link.confirmation_id is null or o.current_confirmation_id = link.confirmation_id)
    ) official on true
    -- The caller's own level change, only when both the statistics fact and the rating
    -- calculation belong to the linked version. Rounded as rating history shows it.
    left join lateral (
      select pg_catalog.round(f.before_level, 2) as before_level,
          pg_catalog.round(f.after_level, 2) as after_level
        from public.statistics_participant_facts f
        join public.statistics_group_facts g
          on g.game_group_id = f.game_group_id and g.proposal_version = link.proposal_version
        join public.player_rating_events re
          on re.game_group_id = f.game_group_id and re.user_id = f.user_id
        cross join lateral (
          select k.is_active, k.proposal_version
            from public.player_rating_event_sources k
           where k.rating_event_id = re.id and k.projection_revision <= public.rating_committed_revision()
           order by k.projection_revision desc limit 1
        ) source
       where n.kind = 'result_confirmed' and official.ratable_eligible is not null
         and f.game_group_id = p.id and f.user_id = v_actor_id and f.rating_calc_revision is not null
         and source.is_active and source.proposal_version = link.proposal_version
    ) level on true
   where n.id = any(coalesce(p_notification_ids, '{}'::uuid[]))
     and n.recipient_user_id = v_actor_id
     and n.category = 'results'
     and n.target_type = 'result_available'
     and n.kind in ('result_review_needed', 'result_added', 'result_corrected',
       'result_disputed', 'result_confirmed', 'result_deadline_reminder',
       'result_amendment_resolved', 'result_amendment_requested', 'result_amendment_accepted', 'result_amendment_rejected', 'result_repair_queued', 'result_repair_applied', 'result_repair_failed')
     and (
       e.created_by = v_actor_id
       or public.is_community_admin(e.community_id)
       or exists (
         select 1 from public.match_event_registrations r
          where r.match_event_id = e.id
            and r.user_id = v_actor_id
            and r.lifecycle = 'accepted'
            and r.cancelled_at is null
       )
     )
  union all
  select n.id, n.kind, e.id, e.community_id, null::uuid, null::bigint,
         null::bigint, null::text, null::bigint, null::text, true,
         null::text, null::integer, null::integer, null::text, null::text,
         null::timestamptz, e.venue_name, e.starts_at, e.timezone, true,
         null::jsonb, null::jsonb, null::jsonb, null::text, null::numeric, null::numeric, false, false, false
    from public.notifications n
    join public.match_event_result_entry_ready_dispatch dispatch
      on dispatch.notification_id = n.id
     and dispatch.creator_user_id = n.recipient_user_id
    join public.match_events e on e.id = dispatch.match_event_id
      and e.id = n.target_id
      and e.community_id is not distinct from n.community_id
   where n.id = any(coalesce(p_notification_ids, '{}'::uuid[]))
     and n.recipient_user_id = v_actor_id
     and n.category = 'results'
     and n.target_type = 'match_event'
     and n.kind = 'result_entry_ready'
     and (
       e.created_by = v_actor_id
       or public.is_community_admin(e.community_id)
       or exists (
         select 1 from public.match_event_registrations r
          where r.match_event_id = e.id
            and r.user_id = v_actor_id
            and r.lifecycle = 'accepted'
            and r.cancelled_at is null
       )
     );
end $function$;

revoke all on function public.get_my_result_notification_contexts(uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_result_notification_contexts(uuid[])
  to authenticated, service_role;
