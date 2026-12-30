import { existsSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from '@playwright/test';
import { e2eBuildEnv } from './scripts/e2e-build-env.mjs';
import { ensureTestStackEnv } from './scripts/test-stack-env.mjs';

// `/verify-feature` scenarios (PAF-408): specs under verify/<ID>/, run only through
// `pnpm verify:feature`, headed, slowed and recorded at a mobile viewport. The app is mobile only,
// so no project sets a device or viewport of its own. Not derived from playwright.config.ts, which
// resolves stack A on load: the preview target must not touch it.
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(name + ' is missing: run pnpm verify:feature');
  return value;
}

const target = required('VERIFY_TARGET');
if (target !== 'local' && target !== 'preview') throw new Error('VERIFY_TARGET is invalid');
const runDir = required('VERIFY_RUN_DIR');
const baseURL = required('VERIFY_BASE_URL');
required('VERIFY_PASSWORD');
const issueDir = required('VERIFY_DIR');
// `preview-only/` is collected for the preview alone, so local never reports it as skipped. The
// script refuses a run with nothing to collect.
const folders = target === 'local' ? ['scenarios'] : ['scenarios', 'preview-only'];

export default defineConfig({
  testDir: path.join(issueDir, 'scenarios'),
  projects: folders
    .map((name) => ({ name, testDir: path.join(issueDir, name) }))
    .filter(({ testDir }) => existsSync(testDir)),
  outputDir: path.join(runDir, 'artifacts'),
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 300_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['json', { outputFile: path.join(runDir, 'results.json') }]],
  use: {
    baseURL,
    // Without these a locator that never appears waits until the test timeout.
    actionTimeout: 60_000,
    navigationTimeout: 60_000,
    headless: false,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'en-US',
    serviceWorkers: 'block',
    trace: 'on',
    launchOptions: { slowMo: Number(required('VERIFY_SLOW_MO')), args: ['--hide-scrollbars'] }
  },
  // The preview is already deployed: no build, and nothing is started or written locally.
  // Keep the array form: the JSON reporter writes a single `webServer` object, with its env and so
  // the service-role key, into results.json.
  ...(target === 'local'
    ? {
        webServer: [
          {
            command: 'pnpm build && pnpm preview --port 4173',
            url: baseURL,
            reuseExistingServer: false,
            timeout: 180_000,
            env: e2eBuildEnv(ensureTestStackEnv(process.env, undefined, { stack: 'a' }))
          }
        ]
      }
    : {})
});
