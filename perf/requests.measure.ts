import { spawn } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { waitForHydratedPage } from '../e2e/auth-helpers';
import { resultFixtures } from '../e2e/matches-results-fixtures';
import { stackIdentity } from '../scripts/test-stacks.mjs';

// Requests per page type, observed on both sides: server function calls in the browser, Supabase
// calls in the API gateway (Kong) log of test stack A. Nothing else may use stack A meanwhile.
// "open" is a full load (server-rendered, so its server functions are not HTTP calls), "read" is
// one return to the foreground, "idle" is one visible minute without input.

const IDLE_MS = 60_000;
/** Under the old cadence's 1 s minimum pause after a read, so one return counts one read. */
const READ_WINDOW_MS = 900;
const GATEWAY_LINE =
  /"(?:GET|POST|PATCH|PUT|DELETE|HEAD) (\/(?:rest|auth|storage|realtime|functions)\/v1\/[^ ?"]*)/;

/** Live tail of the gateway log: `calls` grows by one path per Supabase request. */
function gatewayLog() {
  const calls: string[] = [];
  const child = spawn('docker', [
    'logs',
    '--follow',
    '--tail',
    '0',
    'supabase_kong_' + stackIdentity('a').projectId
  ]);
  let rest = '';
  child.stdout.on('data', (chunk: Buffer) => {
    const lines = (rest + chunk.toString()).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) {
      const path = GATEWAY_LINE.exec(line)?.[1];
      if (path) calls.push(path);
    }
  });
  return { calls, stop: () => child.kill() };
}

/** Request IDs and file names out of paths, so calls group by endpoint. */
const endpoint = (path: string) =>
  path.startsWith('/storage/') ? '/storage/v1/*' : path.replace('/rest/v1/', '');

function tally(paths: string[]) {
  const counts: Record<string, number> = {};
  for (const path of paths) counts[endpoint(path)] = (counts[endpoint(path)] ?? 0) + 1;
  return counts;
}

async function setVisibility(page: Page, value: 'visible' | 'hidden') {
  await page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
    document.dispatchEvent(new Event('visibilitychange'));
  }, value);
}

test('requests per page read and per idle minute', async ({ browser }) => {
  test.setTimeout(900_000);
  const f = await resultFixtures(browser, { memberCount: 8 });
  const log = gatewayLog();
  try {
    const teams = {
      team_a: [f.creator.id, f.members[0]!.id],
      team_b: [f.members[1]!.id, f.members[2]!.id]
    };
    const submitted = async () => {
      const eventId = await f.completedEvent('friendly', 4);
      const receipt = await f.rpc(f.creator, 'submit_match_event_result', {
        p_match_event_id: eventId,
        p_group_number: 1,
        p_teams: teams,
        p_sets: [
          { position: 1, team_a_games: 6, team_b_games: 4, completed: true },
          { position: 2, team_a_games: 6, team_b_games: 3, completed: true }
        ],
        p_played_local: {
          local: '2026-10-02 18:00:00',
          offset_seconds: 0,
          instant: '2026-10-02T18:00:00.000Z'
        },
        p_court_label: 'Court 1',
        p_request_id: crypto.randomUUID()
      });
      return { eventId, proposalId: String(Reflect.get(Object(receipt), 'proposal_id')) };
    };
    const open = await submitted();
    const confirmed = await submitted();
    await f.rpc(f.members[1]!, 'review_match_event_result', {
      p_proposal_id: confirmed.proposalId,
      p_expected_version: 1,
      p_decision: 'approve',
      p_request_id: crypto.randomUUID()
    });

    const player = f.members[1]!;
    const pages = [
      ['match, open result (player)', player, `/matches/${open.eventId}`],
      ['match, open result (organizer)', f.creator, `/matches/${open.eventId}`],
      ['match, confirmed result (player)', player, `/matches/${confirmed.eventId}`],
      ['dashboard', player, '/dashboard'],
      ['notifications', player, '/notifications'],
      ['community', player, `/community/${f.community}`]
    ] as const;

    const report: Record<string, unknown> = {};
    for (const [name, who, url] of pages) {
      const page = await f.page(who);
      let serverFunctions = 0;
      page.on('request', (request) => {
        if (request.url().includes('/_serverFn/')) serverFunctions += 1;
      });
      const measure = async (run: () => Promise<void>) => {
        const from = log.calls.length;
        const before = serverFunctions;
        await run();
        const paths = log.calls.slice(from);
        return {
          serverFunctions: serverFunctions - before,
          supabase: paths.length,
          calls: tally(paths)
        };
      };
      const opened = await measure(async () => {
        await page.goto(url);
        await waitForHydratedPage(page);
        await page.waitForTimeout(2_000);
      });
      const idle = await measure(() => page.waitForTimeout(IDLE_MS));
      await setVisibility(page, 'hidden');
      await page.waitForTimeout(4_000);
      const read = await measure(async () => {
        await setVisibility(page, 'visible');
        await page.waitForTimeout(READ_WINDOW_MS);
      });
      report[name] = { open: opened, read, idle };
      await page.context().close();
    }
    console.info('REQUESTS ' + JSON.stringify(report, null, 2));
    expect(Object.keys(report)).toHaveLength(pages.length);
  } finally {
    log.stop();
    await f.cleanup();
  }
});
