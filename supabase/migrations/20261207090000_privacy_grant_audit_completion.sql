begin;

-- PAF-199 grant audit completion (continuation of F62).
-- Audit verdicts live in docs/plan/PAF-199-findings.md; the closures below need no application change:
--   player_profiles.invited_by        owner-only rows: no cross-user exposure                          -> left as is (SAFE)
--   community_members.user_id         admins read every membership row of their community             -> rows of a withdrawn
--   community_members.added_by                                                                        identity hidden, column closed
--   community_invitations.invitee_*   invitee / admins read the rows                                  -> same
--   community_invitations.issued_by                                                                   -> column closed
--   community_venues.created_by       every member reads venue rows; the app selects explicit columns   -> column closed
-- Not closable here (community_audit_log actor_user_id/details are read directly by the admin viewer) and
-- already safe (communities.created_by is not granted; notifications, level reviews and rating events are owner-only).

do $columns$
declare r record; v_cols text;
begin
  for r in select * from (values
    ('community_members', array['added_by']),
    ('community_invitations', array['issued_by']),
    ('community_venues', array['created_by'])) as t(tbl, cols) loop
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

create policy community_members_hide_withdrawn on public.community_members
  as restrictive for select to authenticated using (not public.is_withdrawn_participant(user_id));
create policy community_invitations_hide_withdrawn on public.community_invitations
  as restrictive for select to authenticated using (not public.is_withdrawn_participant(invitee_user_id));

commit;
