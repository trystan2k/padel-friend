# PAF-284 findings ledger

| id | severity | scope | location | title | status | owner | iteration | disposition evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | minor | required | supabase/migrations/20261228090000_match_list_filters.sql | Reserve player of a started match whose cutoff is not yet processed is in `past` but in neither history nor `organized_past` | open | owner decision | 0 | PAF-287 AC on `past` coverage; clears when the scheduler processes the cutoff. To confirm with the owner before the PR |
| F2 | minor | required | src/features/matches/AvailableMatches.tsx | A connection drop during a filter request may show the protected-route error screen instead of keeping the old list | open | implementer | 0 | PAF-288 edge case "Offline while changing a filter"; reported by the Unit 4 implementer, unverified |
