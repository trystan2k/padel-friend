import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  PUBLIC_BUILD_FILE,
  assertTupleMatchesBuild,
  buildEnvLines,
  main,
  manifestJson,
  parsePublicBuild,
  provisionE2e,
  readPublicBuild
} from '../scripts/ci-test-env.mjs';
import { INTEGRATION_SHARDS } from '../scripts/ci-integration-shards.mjs';
import { E2E_WEB_PUSH_ENV, devVarsContent } from '../scripts/e2e-build-env.mjs';
import { FAKE_SERVICE_KEY, TEST_TUPLE, testStatusOutput } from './helpers/test-stack-status';

const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
const action = readFileSync('.github/actions/supabase-start/action.yml', 'utf8');

// A job body ends at the next job key or at the next job's leading top-level comment block.
function job(name: string): string {
  const match = new RegExp(
    `^  ${name}:\\n([\\s\\S]*?)(?=^  [a-z0-9-]+:\\n|^  #|(?![\\s\\S]))`,
    'm'
  ).exec(workflow);
  const body = match?.[1];
  if (body === undefined) throw new Error(`job ${name} not found`);
  return body;
}

// Executable YAML only: full-line comments may name tools or flags a job deliberately avoids.
const withoutComments = (body: string) =>
  body
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');

const BUILD = { supabaseUrl: 'http://127.0.0.1:55421', publishableKey: 'sb_publishable_fake' };
const liveExec = (overrides = {}) => vi.fn<() => string>(() => testStatusOutput(overrides));
const sink = () => ({ write: vi.fn<(text: string) => unknown>() });

function withTempDir<T>(run: (dir: string) => T): T {
  const dir = mkdtempSync(path.join(tmpdir(), 'ci-test-env-'));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('public test build descriptor', () => {
  it('pins the test API and a local publishable key, never a private value', () => {
    const text = readFileSync(PUBLIC_BUILD_FILE, 'utf8');
    const build = readPublicBuild();
    expect(build.supabaseUrl).toBe('http://127.0.0.1:55421');
    expect(build.publishableKey).toMatch(/^sb_publishable_/);
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(['publishableKey', 'supabaseUrl']);
    expect(text).not.toMatch(/service|secret|eyJ|postgres/i);
  });

  it('rejects the dev API, other keys and malformed input', () => {
    expect(() => parsePublicBuild('{')).toThrow(/not valid JSON/);
    expect(() =>
      parsePublicBuild(JSON.stringify({ ...BUILD, supabaseUrl: 'http://127.0.0.1:55321' }))
    ).toThrow(/test API/);
    expect(() => parsePublicBuild(JSON.stringify({ ...BUILD, publishableKey: 'eyJ.a.b' }))).toThrow(
      /publishable key/
    );
  });

  it('renders GITHUB_ENV lines and a manifest with the public pair only', () => {
    // The shared build is the keyless e2e-mode build: public pair plus the e2e bindings, no secret.
    expect(buildEnvLines(BUILD)).toBe(
      [
        'BUILD_SUPABASE_URL=http://127.0.0.1:55421',
        'BUILD_SUPABASE_PUBLISHABLE_KEY=sb_publishable_fake',
        'E2E_BUILD=true',
        'E2E_BUILD_KEYLESS=true',
        'APP_ORIGIN=http://127.0.0.1:4173',
        'WEB_PUSH_ENABLED=true',
        'WEB_PUSH_VAPID_PUBLIC_KEY=' + E2E_WEB_PUSH_ENV.WEB_PUSH_VAPID_PUBLIC_KEY,
        'WEB_PUSH_VAPID_KEY_ID=e2e-test',
        ''
      ].join('\n')
    );
    expect(buildEnvLines(BUILD)).not.toMatch(/SERVICE_ROLE|postgres/i);
    expect(JSON.parse(manifestJson({ sha: 'abc', runId: '7' }, BUILD))).toEqual({
      sha: 'abc',
      runId: '7',
      ...BUILD
    });
  });
});

describe('E2E lane provisioning', () => {
  const descriptor = (dir: string) => {
    const file = path.join(dir, 'descriptor.json');
    writeFileSync(file, JSON.stringify(BUILD));
    return file;
  };
  const manifest = (dir: string, value: object = BUILD) => {
    const file = path.join(dir, 'build-manifest.json');
    writeFileSync(file, JSON.stringify({ sha: 'abc', runId: '1', ...value }));
    return file;
  };

  it('masks the live service key and writes it only to the extracted .dev.vars', () => {
    withTempDir((dir) => {
      const devVarsFile = path.join(dir, '.dev.vars');
      const out = sink();
      provisionE2e({
        manifestFile: manifest(dir),
        devVarsFile,
        descriptorFile: descriptor(dir),
        exec: liveExec(),
        out
      });
      expect(out.write).toHaveBeenCalledWith(`::add-mask::${FAKE_SERVICE_KEY}\n`);
      const text = readFileSync(devVarsFile, 'utf8');
      expect(text).toBe(devVarsContent(TEST_TUPLE));
      expect(text).toContain(`SUPABASE_SERVICE_ROLE_KEY=${FAKE_SERVICE_KEY}\n`);
      // The e2e config mode bakes the text bindings; the file carries the one declared secret only.
      expect(text.trim().split('\n')).toHaveLength(1);
      expect(text).not.toMatch(/postgres|DATABASE_URL/);
    });
  });

  it('fails without writing when the live public pair differs from the baked build', () => {
    withTempDir((dir) => {
      const devVarsFile = path.join(dir, '.dev.vars');
      const write = vi.fn<(file: string, data: string) => void>();
      expect(() =>
        provisionE2e({
          manifestFile: manifest(dir),
          devVarsFile,
          descriptorFile: descriptor(dir),
          exec: liveExec({ PUBLISHABLE_KEY: 'sb_publishable_other' }),
          write,
          out: sink()
        })
      ).toThrow(/differs from the public config baked/);
      expect(write).not.toHaveBeenCalled();
    });
  });

  it('fails when the manifest disagrees with the checked-in descriptor', () => {
    withTempDir((dir) => {
      expect(() =>
        provisionE2e({
          manifestFile: manifest(dir, { ...BUILD, publishableKey: 'sb_publishable_other' }),
          devVarsFile: path.join(dir, '.dev.vars'),
          descriptorFile: descriptor(dir),
          exec: liveExec(),
          out: sink()
        })
      ).toThrow(/differs from the checked-in/);
    });
  });

  it('fails closed without a test stack and never echoes values', () => {
    withTempDir((dir) => {
      const exec = () => {
        throw new Error('no stack');
      };
      const attempt = () =>
        provisionE2e({
          manifestFile: manifest(dir),
          devVarsFile: path.join(dir, '.dev.vars'),
          descriptorFile: descriptor(dir),
          exec,
          out: sink()
        });
      expect(attempt).toThrow(/pnpm test:stack:up/);
    });
  });

  it('compares the public pair exactly', () => {
    expect(() =>
      assertTupleMatchesBuild(
        { ...TEST_TUPLE, VITE_SUPABASE_PUBLISHABLE_KEY: BUILD.publishableKey },
        BUILD
      )
    ).not.toThrow();
    expect(() =>
      assertTupleMatchesBuild(TEST_TUPLE, { ...BUILD, publishableKey: 'sb_publishable_other' })
    ).toThrow(/differs from the public config baked/);
  });

  it('rejects unknown commands', () => {
    expect(() => main(['nope'])).toThrow(/Usage/);
  });
});

describe('ci.yml test-stack contract', () => {
  it('keeps job names, the three-lane matrix and the checks aggregate', () => {
    for (const name of [
      'changes',
      'static',
      'static-docs',
      'unit',
      'integration',
      'integration-coverage',
      'e2e',
      'e2e-report',
      'checks'
    ])
      expect(workflow).toMatch(
        new RegExp(`^  ${name}:\\n    name: ${name === 'e2e' ? 'e2e \\(' : name}`, 'm')
      );
    expect(workflow).toContain('lane: [functional-1, functional-2, serial]');
    expect(job('e2e-report')).toContain('-ne 3 ]]');
    expect(workflow).toContain(
      'needs: [changes, static, static-docs, unit, integration, integration-coverage, e2e]'
    );
  });

  it('never addresses the dev stack or a root .env', () => {
    expect(workflow).not.toMatch(/\b5532\d\b/);
    expect(workflow).not.toMatch(/pnpm exec supabase|supabase (start|status|db reset)/);
    expect(workflow).not.toMatch(/>>?\s*\.env\b/);
    // The only publishable-key literal allowed is the obvious fake of the credential-free preview guard step.
    const withoutPreviewGuard = workflow.replace(
      /      - name: Guard a real preview build[\s\S]*?(?=\n      - run: pnpm knip)/,
      ''
    );
    expect(withoutPreviewGuard).not.toContain('sb_publishable_');
    expect(workflow.match(/sb_publishable_\w*/g)).toEqual([
      'sb_publishable_ci_fake_key',
      'sb_publishable_ci_fake_key'
    ]);
    expect(action).not.toMatch(/pnpm exec supabase/);
  });

  it('keeps static service-free and bakes the descriptor pair', () => {
    const body = job('static');
    expect(body).not.toContain('supabase-start');
    expect(body).not.toMatch(/docker|test:stack|supabase-start|supabase (start|status)/i);
    expect(body).toContain('node scripts/ci-test-env.mjs build-env >> "$GITHUB_ENV"');
    expect(body).toContain('VITE_SUPABASE_URL: ${{ env.BUILD_SUPABASE_URL }}');
    expect(body).toContain(
      'VITE_SUPABASE_PUBLISHABLE_KEY: ${{ env.BUILD_SUPABASE_PUBLISHABLE_KEY }}'
    );
    expect(body).toContain('node scripts/ci-test-env.mjs manifest "$GITHUB_SHA" "$GITHUB_RUN_ID"');
    expect(body).not.toMatch(/SERVICE_ROLE/);
  });

  it('starts only the test stack through the composite action', () => {
    expect(action).toContain('pnpm test:stack:up');
    expect(action).toContain("'test/stack/supabase/config.toml'");
    expect(action).toContain("'pnpm-lock.yaml'");
    expect(action).toContain('docker save');
    // Lean profile on start, and an image-cache key scoped to it (profile list lives in test-stack.mjs).
    expect(action).toMatch(
      /env:\n\s+TEST_STACK_PROFILE: ci-lean\n\s+run: \|\n[^\n]*\n\s+pnpm test:stack:up/
    );
    expect(action).toContain('key: supabase-images-v3-ci-lean-');
    expect(action).toContain("'scripts/test-stack.mjs'");
    expect(action).not.toMatch(/^\s+restore-keys:/m);
    expect(action).not.toMatch(/docker volume|\.env|SERVICE_ROLE|KEY=/i);
    expect(job('unit')).not.toContain('supabase-start');
    expect(job('integration').match(/uses: \.\/\.github\/actions\/supabase-start/g)).toHaveLength(
      1
    );
    expect(job('e2e').match(/uses: \.\/\.github\/actions\/supabase-start/g)).toHaveLength(1);
  });

  it('reserves the test stack ports and replaces rerun artifacts that are downloaded', () => {
    expect(action.indexOf('ip_local_reserved_ports=55420-55429,55483')).toBeGreaterThan(-1);
    expect(action.indexOf('ip_local_reserved_ports')).toBeLessThan(
      action.indexOf('pnpm test:stack:up\n        printf')
    );
    for (const name of [
      'integration-evidence-${{ matrix.shard }}',
      'e2e-blob-report-${{ matrix.lane }}'
    ])
      expect(workflow).toMatch(
        new RegExp(`name: ${name.replace(/[${}.]/g, '\\$&')}\\n(\\s+#.*\\n)?\\s+overwrite: true`)
      );
  });

  it('restores the populated-upgrade state on the test stack and watches the stack files', () => {
    const body = job('integration');
    expect(body).toMatch(/id: final-reset\n\s+if: always\(\) && [^\n]+\n\s+run: pnpm db:reset\n/);
    expect(body).toContain('run: pnpm db:types:check');
    expect(body).toContain('pnpm test:integration');
  });

  it('shards integration across independent stacks and runs once-only checks on one shard', () => {
    const body = job('integration');
    expect(body).toContain('name: integration (${{ matrix.shard }}/4)');
    const shards = (/shard: \[([^\]]+)\]/.exec(body)?.[1] ?? '')
      .split(',')
      .map((s) => Number(s.trim()));
    expect(shards).toEqual(Array.from({ length: INTEGRATION_SHARDS }, (_, index) => index + 1));
    expect(body).toContain(
      'pnpm test:integration "--shard=$SHARD/' + String(INTEGRATION_SHARDS) + '"'
    );
    expect(withoutComments(body)).not.toContain('--passWithNoTests');
    expect(body).toContain('save: ${{ matrix.shard == 1 }}');
    expect(body).toContain(
      "if: matrix.shard == 2 && needs.static.outputs.populated-upgrade == 'true'"
    );
    expect(body).toContain(
      "if: always() && matrix.shard == 2 && needs.static.outputs.populated-upgrade == 'true'"
    );
    expect(body).toMatch(/if: matrix\.shard == 2\n\s+run: pnpm db:types:check\n/);
    expect(body).toContain(
      'node scripts/ci-integration-shards.mjs discover artifacts/integration-discovery.json'
    );
    expect(body).toContain('name: integration-evidence-${{ matrix.shard }}');
    expect(body).toContain('artifacts/integration-discovery.json');
    expect(body).toContain('fail-fast: false');
  });

  it('skips heavy integration files per PR and runs only them in the unrequired nightly', () => {
    // Only pull requests skip: main pushes gate releases, so the empty value runs every file.
    expect(job('integration')).toContain(
      "INTEGRATION_HEAVY: ${{ github.event_name == 'pull_request' && 'skip' || '' }}"
    );
    const nightly = readFileSync('.github/workflows/nightly-integration.yml', 'utf8');
    expect(nightly).toContain('schedule:');
    expect(nightly).toContain('workflow_dispatch:');
    expect(nightly).toContain('uses: ./.github/actions/supabase-start');
    expect(nightly).toContain('INTEGRATION_HEAVY: only');
    expect(nightly).toContain('INTEGRATION_PHASE: serial');
    expect(nightly).not.toContain('continue-on-error');
    expect(withoutComments(workflow)).not.toContain('nightly');
  });

  it('verifies shard coverage service-free and requires it in checks', () => {
    const body = job('integration-coverage');
    expect(body).toContain("if: ${{ always() && needs.integration.result != 'skipped' }}");
    expect(body).toContain('pattern: integration-evidence-*');
    expect(body).toContain(
      'run: node scripts/ci-integration-shards.mjs verify integration-evidence'
    );
    expect(withoutComments(body)).not.toMatch(/supabase|pnpm install|test:stack/i);
    const checks = job('checks');
    expect(checks).toContain(
      'INTEGRATION_COVERAGE_RESULT: ${{ needs.integration-coverage.result }}'
    );
    expect(checks.match(/"\$INTEGRATION_COVERAGE_RESULT" != success/g)).toHaveLength(1);
    expect(checks.match(/"\$INTEGRATION_COVERAGE_RESULT" != skipped/g)).toHaveLength(2);
    const pattern = /pattern='([^']+)'/.exec(workflow)?.[1] ?? '';
    const watched = new RegExp(pattern);
    for (const file of [
      'test/stack/supabase/config.toml',
      'test/stack/public-build.json',
      'scripts/test-stack.mjs',
      'scripts/test-stack-env.mjs',
      'scripts/test-populated-migration-up.mjs',
      'supabase/migrations/1.sql'
    ])
      expect(file).toMatch(watched);
  });

  it('packages Build Output v1 as the shared build and never the key file', () => {
    const body = job('static');
    expect(body).toContain(
      'tar -cf "$RUNNER_TEMP/app-build/app-build.tar" .cloudflare/output src/routeTree.gen.ts design-tokens/dist'
    );
    expect(body).not.toMatch(/\.wrangler|dist\/(?:server|client)|tar [^\n]*\.dev\.vars/);
    expect(body).toContain('pnpm exec cf deploy --prebuilt --dry-run');
    expect(body).toContain("CF_SEND_TELEMETRY: 'false'");
    expect(body).not.toMatch(/CLOUDFLARE_API_TOKEN|CLOUDFLARE_ACCOUNT_ID/);
    for (const name of ['unit', 'e2e']) {
      const consumer = job(name);
      expect(consumer).toContain(
        'test -f .cloudflare/output/v1/config.json && test -f .cloudflare/output/v1/workers/default/worker.config.json'
      );
      // The consumers only run an e2e-mode build; a production-mode artifact must fail here.
      expect(consumer).toContain('buildContext.mode")" = e2e');
      expect(consumer).not.toMatch(/wrangler|dist\/server|dist\/client/);
    }
  });

  it('meets a real preview build in the guard on every PR without secrets or touching the shared artifact', () => {
    const body = job('static');
    const step = body.slice(body.indexOf('      - name: Guard a real preview build'));
    const guard = step.slice(0, step.indexOf('\n      - run: pnpm knip'));
    expect(guard).toContain('pnpm build:preview');
    expect(guard).toContain('node scripts/preview-deploy-guard.mjs check');
    expect(guard).toContain('PREVIEW_APP_ORIGIN: https://padel-friend-preview.ci-fake.workers.dev');
    expect(guard).toMatch(/PREVIEW_SUPABASE_PROJECT_REF: [a-z]{20}\n/);
    expect(guard).toContain('PREVIEW_SUPABASE_PUBLISHABLE_KEY: sb_publishable_');
    // The e2e selectors from GITHUB_ENV are cleared, and no secret or Cloudflare credential is named.
    expect(guard).toContain("E2E_BUILD: ''");
    expect(guard).not.toMatch(/secrets\.|CLOUDFLARE_|SERVICE_ROLE|ACCESS_TOKEN|DB_PASSWORD/);
    // It rewrites .cloudflare/output, so it must come after the shared build is tarred and uploaded.
    for (const earlier of [
      'tar -cf "$RUNNER_TEMP/app-build/app-build.tar"',
      'name: Upload shared build'
    ])
      expect(body.indexOf(earlier)).toBeLessThan(body.indexOf('name: Guard a real preview build'));
    // The guard checks a PR-root shaped copy, never the workspace itself.
    expect(guard).toContain('PR_ROOT="$root"');
    expect(guard).toContain('cp -R .cloudflare/output "$root/.cloudflare/output"');
  });

  it('verifies the live public pair per lane and writes the key only to the root .dev.vars.e2e', () => {
    const body = job('e2e');
    expect(body).toContain(
      'node scripts/ci-test-env.mjs provision-e2e "$RUNNER_TEMP/app-build/build-manifest.json" .dev.vars.e2e'
    );
    expect(body).toContain('pnpm test:e2e');
    expect(body).toContain("E2E_GATE_PREBUILT: '1'");
    expect(body).not.toMatch(/GITHUB_ENV|SERVICE_ROLE/);
  });
});

describe('ci.yml concurrency', () => {
  it('cancels superseded pull request runs only', () => {
    expect(workflow).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
    // A group keyed on the ref would let a newer push to main cancel the release commit's CI run.
    expect(workflow).toContain('|| github.sha }}');
    expect(workflow).not.toMatch(/cancel-in-progress: true/);
  });
});

describe('ci.yml change-set gate', () => {
  it('never filters the workflow trigger by path', () => {
    // A workflow skipped by a path filter reports no check run, so a required `CI / checks` would
    // stay "Expected" forever and block every documentation-only pull request.
    expect(workflow).not.toMatch(/^\s+(paths|paths-ignore):/m);
  });

  it('gates every build and test job on the classifier verdict', () => {
    expect(job('static')).toContain("if: needs.changes.outputs.mode != 'docs'");
    for (const name of ['unit', 'integration', 'e2e'])
      expect(job(name)).toContain("if: needs.changes.outputs.mode == 'code'");
    expect(job('integration-coverage')).toContain('needs: integration');
    expect(job('static-docs')).toContain("if: needs.changes.outputs.mode == 'docs'");
    expect(job('changes')).toContain('run: |');
    expect(job('changes')).toContain('node scripts/ci-changes.mjs');
    expect(job('changes')).toContain('mode: ${{ steps.classify.outputs.mode }}');
  });

  it('hands the release-please PR context to the classifier', () => {
    const body = job('changes');
    expect(body).toContain('PR_HEAD_REF: ${{ github.event.pull_request.head.ref }}');
    expect(body).toContain('PR_HEAD_REPO: ${{ github.event.pull_request.head.repo.full_name }}');
    expect(body).toContain('BASE_REPO: ${{ github.repository }}');
  });

  it('runs the static lane only for a release PR and no build or test phase', () => {
    const body = job('checks');
    expect(body).toContain('elif [[ "$MODE" == release ]]; then');
    expect(body).toContain('Release PR static lane failed or was cancelled');
    expect(body).toContain('A build or test phase ran for a release pull request');
  });

  it('runs only the format lane for a documentation-only change set', () => {
    const body = job('static-docs');
    expect(body).toContain('run: pnpm format:check');
    expect(body).not.toMatch(/pnpm build|pnpm test|test:stack|supabase|playwright/i);
  });

  it('fails closed when the classifier and the jobs disagree', () => {
    const body = job('checks');
    expect(body).toContain(
      'needs: [changes, static, static-docs, unit, integration, integration-coverage, e2e]'
    );
    expect(body).toContain('Change classification failed or reported no verdict');
    expect(body).toContain('Required CI phase failed, was cancelled, or was unexpectedly skipped');
    expect(body).toContain('Documentation-only lane must not run for a code change set');
    expect(body).toContain('A build or test phase ran for a documentation-only change set');
    expect(body).toContain('Documentation-only format lane did not succeed');
  });

  it('does not merge E2E reports when the lanes were skipped', () => {
    expect(job('e2e-report')).toContain("if: ${{ always() && needs.e2e.result != 'skipped' }}");
  });
});

describe('static job knip is service-free', () => {
  it('never lets knip execute the stack-bound Playwright/Vitest integration configs', () => {
    const knip: unknown = JSON.parse(readFileSync('knip.json', 'utf8'));
    expect(knip).toMatchObject({ vitest: false, playwright: { config: [] } });
  });

  it('passes with no test stack available (static job has no Supabase)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'knip-no-stack-'));
    try {
      writeFileSync(path.join(dir, 'pnpm'), '#!/bin/sh\necho no stack >&2\nexit 1\n', {
        mode: 0o755
      });
      const result = spawnSync('node_modules/.bin/knip', [], {
        encoding: 'utf8',
        env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH }
      });
      expect(result.stdout + result.stderr).not.toMatch(/Error loading|Test Supabase stack/);
      expect(result.status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
