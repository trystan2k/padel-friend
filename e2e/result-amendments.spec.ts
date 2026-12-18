import { expect, test } from '@playwright/test';
import { acquireRatingSuite, releaseRatingSuite } from './rating-suite-lock';
import { sql } from './matches-management-fixtures';
import { amendmentFixtures, repairNow } from './result-amendments-fixtures';

type Fixtures = Awaited<ReturnType<typeof amendmentFixtures>>;
let f: Fixtures;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(1_500_000);
  await acquireRatingSuite();
  f = await amendmentFixtures(browser);
});
test.afterAll(async () => {
  test.setTimeout(180_000);
  await f?.cleanup();
});
// Declared after the cleanup hook so the suite lock is released last.
test.afterAll(releaseRatingSuite);
test.beforeEach(() => test.setTimeout(180_000));

const ratingEvents = (eventId: string) =>
  sql(
    `select count(*)::int as n from public.player_rating_events where match_event_id='${eventId}'`
  );

test('Friendly correction publishes with no rating events and the Incomplete original gains them once corrected', async () => {
  const friendly = await f.confirmed('friendly');
  const friendlyJob = await f.accepted(friendly);
  expect(await repairNow(friendlyJob.jobId)).toBe('succeeded');
  expect(await ratingEvents(friendly.eventId)).toEqual([{ n: 0 }]);
  expect((await f.proposal(friendly.eventId)).classification).toBe('team_b');

  const incomplete = await f.confirmed('competitive', true);
  expect(await ratingEvents(incomplete.eventId)).toEqual([{ n: 0 }]);
  const incompleteJob = await f.accepted(incomplete);
  expect(await repairNow(incompleteJob.jobId)).toBe('succeeded');
  expect(await ratingEvents(incomplete.eventId)).toEqual([{ n: 4 }]);
  expect((await f.proposal(incomplete.eventId)).classification).toBe('team_b');
});
