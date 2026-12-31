import base from '../playwright.config';

const server = [base.webServer].flat()[0]!;

// `pnpm measure:requests`: a measurement, not part of the E2E suite. Same preview build, test stack
// and global setup as E2E.
export default {
  ...base,
  testDir: '.',
  testMatch: 'requests.measure.ts',
  globalSetup: '../e2e/global-setup.ts',
  outputDir: '../test-results/measure',
  workers: 1,
  retries: 0,
  webServer: { ...server, cwd: '..' }
};
