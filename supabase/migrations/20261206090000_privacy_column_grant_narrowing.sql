begin;

-- PAF-199 Codex re-review round 3 (F62, F63).
--   F62  column-level SELECT on every directly readable table whose re-keyed identity columns carry the stable
--        tombstone id (the RPC readers hand out scope-local refs; the Data API no longer returns the raw id)
--   F63  a correction / amendment candidate for a result that contains an erased player may send back the
--        scope-local ref the reader returned: it is resolved server-side against THAT proposal's retained participants

-- Policy expressions are checked against the caller's column privileges too: the creator test moves into a definer
-- predicate so that match_events.created_by itself can be closed.
create function public.is_match_event_creator(p_event_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not public.is_provisional_actor()
    and exists (select 1 from public.match_events e where e.id = p_event_id and e.created_by = (select auth.uid()));
$$;
revoke all on function public.is_match_event_creator(uuid) from public, anon;
grant execute on function public.is_match_event_creator(uuid) to authenticated;

do $policies$
declare r record; v_expr text; v_new text;
begin
  for r in select * from (values
    ('match_event_invites', 'match_invite_read'), ('match_event_registrations', 'match_registration_read'),
    ('match_event_audit_log', 'match_audit_manager_read'), ('match_event_result_proposals', 'match_result_proposal_reader_read'),
    ('match_event_result_reviews', 'match_result_review_reader_read'),
    ('match_event_result_confirmations', 'match_result_confirmation_reader_read')) as t(tbl, pol) loop
    select pg_catalog.pg_get_expr(p.polqual, p.polrelid) into v_expr from pg_catalog.pg_policy p
      where p.polrelid = pg_catalog.format('public.%I', r.tbl)::regclass and p.polname = r.pol;
    if v_expr is null then raise exception 'Policy % on % not found', r.pol, r.tbl; end if;
    v_new := pg_catalog.replace(pg_catalog.replace(v_expr,
      'e.created_by = ( SELECT auth.uid() AS uid)', 'public.is_match_event_creator(e.id)'),
      'e.created_by = auth.uid()', 'public.is_match_event_creator(e.id)');
    if v_new = v_expr or v_new like '%created_by%' then
      raise exception 'Policy % on %: creator predicate not replaced exactly: %', r.pol, r.tbl, v_expr;
    end if;
    execute pg_catalog.format('alter policy %I on public.%I using (%s)', r.pol, r.tbl, v_new);
  end loop;
end $policies$;

-- F62 -------------------------------------------------------------------------------------------------------------
do $columns$
declare r record; v_cols text;
begin
  for r in select * from (values
    ('match_events', array['created_by', 'published_by', 'cancelled_by']),
    -- The subject column of registrations/invites is the row key of their RLS contract (own rows, creator reads), so
    -- rows OF a withdrawn identity are hidden below instead; the actor/payload columns are closed.
    ('match_event_registrations', array['removed_by', 'resolved_by']),
    ('match_event_invites', array['invited_by', 'responded_by', 'submission_result']),
    ('match_event_audit_log', array['before_data', 'after_data']),
    ('leagues', array['owner_id', 'closed_by', 'create_input'])) as t(tbl, cols) loop
    if pg_catalog.has_table_privilege('authenticated', pg_catalog.format('public.%I', r.tbl), 'SELECT') then
      select pg_catalog.string_agg(pg_catalog.quote_ident(a.attname), ', ' order by a.attnum) into v_cols
        from pg_catalog.pg_attribute a
        where a.attrelid = pg_catalog.format('public.%I', r.tbl)::regclass and a.attnum > 0 and not a.attisdropped
          and a.attname <> all (r.cols);
      execute pg_catalog.format('revoke select on public.%I from anon, authenticated', r.tbl);
      execute pg_catalog.format('grant select (%s) on public.%I to authenticated', v_cols, r.tbl);
    else
      execute pg_catalog.format('revoke select (%s) on public.%I from anon, authenticated',
        (select pg_catalog.string_agg(pg_catalog.quote_ident(c), ', ') from pg_catalog.unnest(r.cols) c), r.tbl);
    end if;
  end loop;
end $columns$;

-- Rows whose subject is a withdrawn identity stay retained history for the definer readers but are no longer returned
-- by the Data API (the stable tombstone id would otherwise be readable in user_id / invitee_user_id).
create function public.is_withdrawn_participant(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not public.is_provisional_actor()
    and exists (select 1 from public.participant_identities i where i.id = p_id and i.state = 'withdrawn');
$$;
revoke all on function public.is_withdrawn_participant(uuid) from public, anon;
grant execute on function public.is_withdrawn_participant(uuid) to authenticated;

create policy match_event_registrations_hide_withdrawn on public.match_event_registrations
  as restrictive for select to authenticated using (not public.is_withdrawn_participant(user_id));
create policy match_event_invites_hide_withdrawn on public.match_event_invites
  as restrictive for select to authenticated using (not public.is_withdrawn_participant(invitee_user_id));

-- F63 -------------------------------------------------------------------------------------------------------------
-- Replaces a scope-local 'former-...' team entry by the withdrawn identity it stands for, but only when that identity
-- is a retained participant of THIS proposal (any version) and the ref is the one the readers produce for this proposal.
-- Anything else (invented, malformed, other match) is left untouched so the normal fact validation rejects it.
create function privacy_internal.resolve_result_team_refs(p_teams jsonb, p_proposal_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_out jsonb := p_teams; v_side text; v_entry jsonb; v_idx integer; v_id uuid;
begin
  if p_teams is null or pg_catalog.jsonb_typeof(p_teams) <> 'object' then return p_teams; end if;
  foreach v_side in array array['team_a', 'team_b'] loop
    if pg_catalog.jsonb_typeof(p_teams -> v_side) <> 'array' then continue; end if;
    v_idx := 0;
    for v_entry in select e.value from pg_catalog.jsonb_array_elements(p_teams -> v_side) with ordinality e(value, ord) order by e.ord loop
      if pg_catalog.jsonb_typeof(v_entry) = 'string' and (v_entry #>> '{}') like 'former-%' then
        select i.id into v_id from public.participant_identities i
          where i.state = 'withdrawn'
            and privacy_internal.participant_ref(i.id, p_proposal_id) = (v_entry #>> '{}')
            and exists (select 1 from public.match_event_result_proposal_versions pv
              where pv.proposal_id = p_proposal_id and pg_catalog.strpos(pv.teams::text, i.id::text) > 0);
        if found then
          v_out := pg_catalog.jsonb_set(v_out, array[v_side, v_idx::text], pg_catalog.to_jsonb(v_id::text));
        end if;
      end if;
      v_idx := v_idx + 1;
    end loop;
  end loop;
  return v_out;
end $$;
revoke all on function privacy_internal.resolve_result_team_refs(jsonb, uuid) from public, anon, authenticated, service_role;

do $patch$
declare
  r record; v_oid oid; v_def text; v_count integer; v_ns regnamespace;
begin
  for r in select * from (values
    ('public', 'correct_match_event_result',
      $q$  v_event := public.lock_match_event_registration(v_event_id);
  select * into v_proposal from public.match_event_result_proposals p$q$,
      $q$  p_teams := privacy_internal.resolve_result_team_refs(p_teams, p_proposal_id);
  v_event := public.lock_match_event_registration(v_event_id);
  select * into v_proposal from public.match_event_result_proposals p$q$, 1),
    ('public', 'submit_result_amendment_candidate',
      $q$  v_event := public.lock_match_event_registration(v_event_id);
  perform 1 from public.match_event_result_proposals p where p.id = v_proposal_id for update;$q$,
      $q$  p_teams := privacy_internal.resolve_result_team_refs(p_teams, v_proposal_id);
  v_event := public.lock_match_event_registration(v_event_id);
  perform 1 from public.match_event_result_proposals p where p.id = v_proposal_id for update;$q$, 1)
  ) as t(ns, fn, old_text, new_text, expected) loop
    v_ns := r.ns::regnamespace;
    select p.oid into v_oid from pg_catalog.pg_proc p where p.pronamespace = v_ns and p.proname = r.fn;
    v_def := pg_catalog.pg_get_functiondef(v_oid);
    v_count := (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, r.old_text, ''))) / pg_catalog.length(r.old_text);
    if v_count <> r.expected then
      raise exception 'Cannot patch %: expected % occurrence(s), found % of [%]', r.fn, r.expected, v_count, pg_catalog.left(r.old_text, 60);
    end if;
    execute pg_catalog.replace(v_def, r.old_text, r.new_text);
  end loop;
end $patch$;

commit;
