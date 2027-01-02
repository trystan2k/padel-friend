begin;

-- PAF-331: rewrites the stored skill-rank history with the rule of 20270104090000. Kept alone in this file so
-- a release whose data is too large can leave it out and run statistics_rank_rebuild('<community>') once per
-- community afterwards (until then a community corrects itself with its next result or membership change).
--
-- The rebuild holds the global statistics lock until commit, and result confirmations wait for it. Fail
-- the migration instead of blocking them: signed-in calls stop after 8 seconds.
set local lock_timeout = '5s';
set local statement_timeout = '8s';
select public.statistics_rank_rebuild(null);

commit;
