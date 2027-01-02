-- For scenario 05, and last on purpose: it needs the communities of every other file.
-- This player asked to join each public community that approves its members and left again, so Find
-- hides them all and "By request" has nothing to list.
do $seed$
declare c uuid;
begin
  perform verify_paf339.onboard('s05-filter', 'Nil Bravo', 3.5);
  for c in
    select community.id from public.communities community
      join auth.users owner on owner.id = community.created_by
      where community.visibility = 'public' and community.join_policy = 'admin_approval'
        and community.archived_at is null and owner.email like 'verify.%@example.com'
  loop
    perform verify_paf339.as_user('s05-filter');
    perform public.join_public_community(c);
    perform verify_paf339.leave('s05-filter', c);
  end loop;
end $seed$;
