import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Visual selection, used only by the local fast lane (`pnpm test:e2e:fast` excludes it): a test is
// visual when it is tagged @visual or lives in a *-visual.spec.ts file (Playwright greps tags and the
// file path). CI no longer splits by it: the functional lane runs the visual smoke tests too.
export const VISUAL_GREP = '@visual|-visual\\.spec\\.ts';

// Recursive like Playwright's own discovery, so nested specs still land in a lane.
export function listSpecs(dir = 'e2e') {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? listSpecs(`${dir}/${entry.name}`)
        : entry.name.endsWith('.spec.ts')
          ? [`${dir}/${entry.name}`]
          : []
    )
    .sort((a, b) => a.localeCompare(b));
}

// Specs that cannot share a worker pool with the rest get their own lane (own stack, nothing else
// running):
// - result-repairs: the result-repair retry takes the global repair lock and answers "busy" while any
//   other worker finalizes or repairs results.
// - statistics, level-reviews (its fixtures fail with LEVEL_REVIEW_STALE_RATING when a concurrent test
//   bumps the rating revision; seen in CI and local full sweeps): they read and assert GLOBAL
//   rating-revision and statistics-projection state, which every concurrent ranked/result test bumps
//   (observed in complete-check gate runs 1-5, Nov 2026: statistics.spec.ts:177 failed with
//   projection 404s in all five; level-reviews specs also failed with LEVEL_REVIEW_STALE_RATING from
//   the fixture resolve RPC). CI retries had been masking the same race.
//   Mechanism (PAF-175): the statistics 404s were never projection failures; the console-error URL
//   capture showed /virtual:stylex.css. Vite derives import.meta.env.DEV from NODE_ENV, so a build run
//   with NODE_ENV !== 'production' in its environment baked DevStyleXInject's dev branch into the
//   artifact (SSR <link href="/virtual:stylex.css"> + client import of virtual:stylex:runtime). Those
//   virtual modules exist only behind the dev server, so preview answered 404. vite.config.ts now pins
//   DEV and StyleX dev mode to the Vite command, making build output independent of ambient NODE_ENV.
// - pwa, push-deep-links, push-preferences: service-worker registration and push mocks stall (zero test
//   progress, 90-120s timeouts) when parallel browser workers saturate the machine; deterministic in two
//   consecutive full gate runs, green standalone in seconds.
//   Hypothesised mechanism (PAF-175, UNCONFIRMED): the waits were already signal-based. Every real-worker
//   case runs in a fresh context with an empty CacheStorage, so it pays a full worker install (the worker
//   precaches the whole public build through the one preview server) and a controlled reload; under
//   saturation that install may be the long pole, with context.close() then stalling on it. Evidence that
//   would confirm it: a loaded-gate campaign (AC1) whose stalled cases show the install/activation still in
//   flight at timeout, and stalls disappearing once installs are reduced. The shared helper
//   (e2e/service-worker-helpers.ts) subscribes to the worker event before navigating, waits for
//   activated + controlled, verifies script/scope instead of trusting serviceWorkers()[0], and
//   reloads only when still uncontrolled; the static manifest case no longer installs a worker at
//   all. Per-case contexts stay (install/privacy/offline cases assert on a clean cache), so the fence
//   above stays.
// notifications was serial only for its mark-all-read cutoff test, which raced a concurrently arriving
// notification by design. PAF-243 cut that test (the inclusive created_at <= cutoff
// boundary, at C-1ms/C/C+1ms, is covered by test/notifications.store.integration.test.ts) and the remaining tests only read actor-scoped data
// (fresh actors, service workers blocked, no rating/statistics/repair state), so it runs functional.
// A serial spec runs whole, so its @visual tests stay in the serial lane (no test is in two lanes).
// The local gate runs the serial specs with --workers=1 so they are genuinely serial; the CI serial
// lane keeps the default workers and retries=2.
//
// Two lanes, not more: the functional lane holds every other spec, visual smoke tests included.
// Rating-suite-lock holders (e2e/rating-suite-lock.ts: player-ratings, result-amendments,
// release-integrity) therefore share the functional worker pool: the session advisory lock makes them
// take turns across the 2 workers (one waits, bounded by lock_timeout 120s, well above any single
// holder's runtime). result-repairs also takes the lock and stays in the serial lane.
// Enforced in the CI lanes and in the local gate's e2e stage (scripts/complete-check.mjs, via
// gateLanes); standalone `pnpm test:e2e` and `pnpm test:e2e:fast` stay one flat invocation, so a
// local run of those can still hit the "busy" race on these specs.
export const SERIAL_SPECS = [
  'e2e/level-reviews.spec.ts',
  'e2e/push-deep-links.spec.ts',
  'e2e/push-preferences.spec.ts',
  'e2e/pwa.spec.ts',
  'e2e/result-repairs.spec.ts',
  'e2e/statistics.spec.ts'
];

const E2E_DIR = fileURLToPath(new URL('../e2e', import.meta.url));

// Repo-relative `e2e/...` spec path (posix separators) for a spec found under `dir`.
export const repoRelativeSpec = (dir, spec) =>
  `e2e/${path.relative(dir, spec).split(path.sep).join('/')}`;

/**
 * The local gate's e2e invocations as repo-relative spec lists: the main sweep (every spec except
 * SERIAL_SPECS, found by the same recursive discovery as listSpecs) then the serial specs. Throws when
 * a serial spec no longer exists, so the list cannot rot silently.
 */
export function gateLanes(dir = E2E_DIR) {
  const all = listSpecs(dir).map((spec) => repoRelativeSpec(dir, spec));
  const missing = SERIAL_SPECS.filter((spec) => !all.includes(spec));
  if (missing.length > 0) throw new Error(`Serial E2E spec(s) not found: ${missing.join(', ')}`);
  return { main: all.filter((spec) => !SERIAL_SPECS.includes(spec)), serial: [...SERIAL_SPECS] };
}

/**
 * Playwright CLI args for a CI lane: `serial` runs SERIAL_SPECS whole; `functional` runs every other
 * spec file whole (visual smoke tests included, no grep), so each test is selected by exactly one lane.
 */
export function laneArgs(lane, specs = listSpecs()) {
  if (lane === 'serial') return [...SERIAL_SPECS];
  if (lane === 'functional') return specs.filter((spec) => !SERIAL_SPECS.includes(spec));
  throw new Error(`Unknown E2E lane "${lane}"`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.stdout.write(laneArgs(process.argv[2] ?? '').join('\n') + '\n');
}
