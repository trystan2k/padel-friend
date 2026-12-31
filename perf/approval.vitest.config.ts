import { defineConfig } from 'vitest/config';
import integration from '../vitest.integration.config';

// `pnpm measure:approval`: a measurement on test stack A, not part of any gate.
export default defineConfig({
  ...integration,
  test: { ...integration.test, include: ['perf/approval.measure.ts'], exclude: [] }
});
