import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { TEST_ENV_NAMES } from '../scripts/test-stack-env.mjs';
import { testStatusOutput } from './helpers/test-stack-status';
import {
  DEFAULT_SPEC_WEIGHT,
  RATING_LOCK_SPECS,
  SERIAL_SPECS,
  SPEC_WEIGHTS,
  planFunctionalLanes,
  VISUAL_GREP,
  gateLanes,
  repoRelativeSpec,
  laneArgs,
  listSpecs
} from '../scripts/e2e-shards.mjs';

const specs = listSpecs();
const functional = specs.filter((spec) => !/-visual\.spec\.ts$/.test(spec));

describe('listSpecs', () => {
  it('discovers specs recursively, like Playwright, and ignores other files', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'e2e-specs-'));
    try {
      mkdirSync(path.join(root, 'nested/deeper'), { recursive: true });
      for (const file of [
        'a.spec.ts',
        'helper.ts',
        'nested/b.spec.ts',
        'nested/deeper/c.spec.ts'
      ]) {
        writeFileSync(path.join(root, file), '');
      }
      expect(listSpecs(root)).toEqual([
        `${root}/a.spec.ts`,
        `${root}/nested/b.spec.ts`,
        `${root}/nested/deeper/c.spec.ts`
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('repoRelativeSpec', () => {
  it('computes repo-relative paths, including nested specs, without assuming a common prefix', () => {
    expect(repoRelativeSpec('/abs/repo/e2e', '/abs/repo/e2e/home.spec.ts')).toBe(
      'e2e/home.spec.ts'
    );
    expect(repoRelativeSpec('/abs/repo/e2e', '/abs/repo/e2e/nested/deeper/c.spec.ts')).toBe(
      'e2e/nested/deeper/c.spec.ts'
    );
    expect(repoRelativeSpec('/abs/repo/e2e/', '/abs/repo/e2e/a.spec.ts')).toBe('e2e/a.spec.ts');
  });
});

describe('E2E lanes', () => {
  it('selects every spec in exactly one lane', () => {
    const serialLane = laneArgs('serial', specs);
    const all = [
      ...laneArgs('functional-1', specs),
      ...laneArgs('functional-2', specs),
      ...serialLane
    ];
    expect(serialLane).toEqual(SERIAL_SPECS);
    expect(specs.filter((spec) => SERIAL_SPECS.includes(spec))).toEqual(SERIAL_SPECS);
    expect([...all].sort((a, b) => a.localeCompare(b))).toEqual(specs);
    expect(new Set(all).size).toBe(specs.length);
  });

  it('runs whole spec files only: no grep or shard flags, so visual smoke tests stay in a functional lane', () => {
    for (const lane of ['functional-1', 'functional-2', 'serial'])
      expect(laneArgs(lane, specs).every((arg) => arg.endsWith('.spec.ts'))).toBe(true);
    expect([...laneArgs('functional-1', specs), ...laneArgs('functional-2', specs)]).toContain(
      'e2e/matches-visual.spec.ts'
    );
  });

  it('keeps the local gate main sweep equal to the union of the functional lanes', () => {
    expect(gateLanes().main).toEqual(
      [...laneArgs('functional-1', specs), ...laneArgs('functional-2', specs)].sort((a, b) =>
        a.localeCompare(b)
      )
    );
    expect(gateLanes().serial).toEqual(laneArgs('serial', specs));
  });

  it('balances the functional lanes within 10% and keeps the heaviest rating-lock holder alone', () => {
    const load = (lane: string) =>
      laneArgs(lane, specs).reduce(
        (sum: number, spec: string) => sum + (SPEC_WEIGHTS[spec] ?? DEFAULT_SPEC_WEIGHT),
        0
      );
    const [a, b] = [load('functional-1'), load('functional-2')];
    expect(Math.abs(a - b) / Math.max(a, b)).toBeLessThan(0.1);
    const holders = (lane: string) =>
      laneArgs(lane, specs).filter((spec: string) => RATING_LOCK_SPECS.includes(spec));
    expect(holders('functional-1').length + holders('functional-2').length).toBe(3);
    const withIntegrity = ['functional-1', 'functional-2'].find((lane) =>
      holders(lane).includes('e2e/release-integrity.spec.ts')
    );
    expect(withIntegrity).toBeDefined();
    expect(holders(withIntegrity ?? '')).toEqual(['e2e/release-integrity.spec.ts']);
  });

  it('plans deterministically and places an unknown spec in exactly one lane', () => {
    const extended = [...specs, 'e2e/zz-brand-new.spec.ts'].sort((x, y) => x.localeCompare(y));
    expect(planFunctionalLanes(extended)).toEqual(planFunctionalLanes([...extended].reverse()));
    const placed = [...laneArgs('functional-1', extended), ...laneArgs('functional-2', extended)];
    expect(placed.filter((spec: string) => spec === 'e2e/zz-brand-new.spec.ts')).toHaveLength(1);
  });

  it('keeps notifications out of the serial lane and the repair/rating/statistics fences in it', () => {
    expect(SERIAL_SPECS).toHaveLength(6);
    expect(SERIAL_SPECS).not.toContain('e2e/notifications.spec.ts');
    for (const spec of [
      'e2e/level-reviews.spec.ts',
      'e2e/result-repairs.spec.ts',
      'e2e/statistics.spec.ts'
    ])
      expect(SERIAL_SPECS).toContain(spec);
  });

  it('rejects unknown lanes', () => {
    for (const lane of ['functional', 'functional-3', 'visual-1', 'visual', ''])
      expect(() => laneArgs(lane, specs)).toThrow('Unknown E2E lane');
  });
});

describe('visual classification', () => {
  const regex = new RegExp(VISUAL_GREP);

  it('matches every standalone visual spec path and the @visual tag', () => {
    const standalone = specs.filter((candidate) => !functional.includes(candidate));
    expect(standalone.length).toBeGreaterThan(0);
    for (const spec of standalone) expect(regex.test(spec)).toBe(true);
    expect(regex.test('some test @visual')).toBe(true);
    expect(regex.test('e2e/home.spec.ts')).toBe(false);
  });

  it('tags every functional spec that owns a baseline pixel comparison', () => {
    const untagged = functional.filter((spec) => {
      const source = readFileSync(spec, 'utf8');
      return /toHaveScreenshot\(|\bvisualDiff\(/.test(source) && !source.includes("'@visual'");
    });
    expect(untagged).toEqual([]);
  });
});

describe('playwright config', () => {
  async function configFor(
    ci: string | undefined,
    prebuilt?: string,
    prebuiltKey = 'E2E_GATE_PREBUILT',
    stack = true
  ) {
    vi.resetModules();
    // The config resolves the TEST tuple at load; the unit suite answers with a fake status and
    // restores the process env it installs.
    vi.doMock('node:child_process', () => ({
      execFileSync: () => {
        if (!stack) throw new Error('no local stack');
        return testStatusOutput();
      }
    }));
    const previousTuple = TEST_ENV_NAMES.map((name) => [name, process.env[name]] as const);
    for (const name of TEST_ENV_NAMES) delete process.env[name];
    const previousCi = process.env.CI;
    const previousPrebuilt = process.env[prebuiltKey];
    const restore = (key: string, value: string | undefined) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    };
    restore('CI', ci);
    restore(prebuiltKey, prebuilt);
    try {
      return (await import('../playwright.config')).default;
    } finally {
      restore('CI', previousCi);
      restore(prebuiltKey, previousPrebuilt);
      for (const [name, value] of previousTuple) restore(name, value);
      vi.doUnmock('node:child_process');
    }
  }

  it('uses 2 workers on CI and locally', async () => {
    expect((await configFor('1')).workers).toBe(2);
    expect((await configFor(undefined)).workers).toBe(2);
  });

  it('builds a fresh preview unless the CI-verified prebuilt flag is set, never reusing a server', async () => {
    expect((await configFor(undefined)).webServer).toMatchObject({
      command: 'pnpm build && pnpm preview --port 4173',
      reuseExistingServer: false
    });
    expect((await configFor('1', '1')).webServer).toMatchObject({
      command: 'pnpm preview --port 4173',
      reuseExistingServer: false
    });
  });

  it('builds the webServer env from the test tuple, replacing an inherited dev tuple', async () => {
    const previous = process.env.VITE_SUPABASE_URL;
    process.env.VITE_SUPABASE_URL = 'http://127.0.0.1:55321';
    try {
      const env = (await configFor(undefined)).webServer;
      expect(env).toMatchObject({
        env: {
          CLOUDFLARE_INCLUDE_PROCESS_ENV: 'true',
          VITE_SUPABASE_URL: 'http://127.0.0.1:55421',
          SUPABASE_SERVICE_ROLE_KEY: 'fake-service-role-key',
          DATABASE_URL: ''
        }
      });
    } finally {
      if (previous === undefined) delete process.env.VITE_SUPABASE_URL;
      else process.env.VITE_SUPABASE_URL = previous;
    }
  });

  it('refuses to load without the test stack instead of falling back to a dev or keyless config', async () => {
    await expect(configFor(undefined, undefined, 'E2E_GATE_PREBUILT', false)).rejects.toThrow(
      /pnpm test:stack:up/
    );
  });

  it('ignores the legacy E2E_PREBUILT flag inherited from a shell', async () => {
    expect((await configFor(undefined, '1', 'E2E_PREBUILT')).webServer).toMatchObject({
      command: 'pnpm build && pnpm preview --port 4173'
    });
  });
});
