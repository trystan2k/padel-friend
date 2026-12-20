import { describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { PARALLEL_INTEGRATION_FILES } from '../integration-partition';
import {
  E2E_DEV_VARS_FILE,
  e2eBuildEnv,
  requireTestBuildEnv,
  resolveTestBuildEnv,
  writeE2ePreviewVars
} from '../scripts/e2e-build-env.mjs';
import { TEST_TUPLE, testStatusOutput, testStatusOutputFor } from './helpers/test-stack-status';
import {
  INTEGRATION_DB_URL_ENV,
  LOCAL_DB_NAME,
  LOCAL_DB_PORT,
  assertHandoffDatabaseUrl,
  discoverTestDatabaseUrl,
  handoffDatabaseUrl,
  resolveLocalDatabaseUrl
} from '../scripts/integration-db-url.mjs';
import { testEnvFromStatus } from '../scripts/test-stack-env.mjs';
import {
  excludeArgs,
  fileFilters,
  mainIntegration,
  phaseArgs,
  planIntegrationRun,
  probeStackB,
  runIntegration,
  runLockedIntegration
} from '../scripts/run-integration.mjs';

const stubTestEnv = () => TEST_TUPLE;

type Call = { args: string[]; env: Record<string, string | undefined> };

function recorder(statuses: number[] = []) {
  const calls: Call[] = [];
  const run = (
    _command: string,
    args: string[],
    options: { env: Record<string, string | undefined> }
  ) => {
    calls.push({ args, env: options.env });
    return { status: statuses[calls.length - 1] ?? 0 };
  };
  return { calls, run };
}

const integrationFiles = [
  ...readdirSync('test')
    .filter((name) => name.endsWith('.integration.test.ts'))
    .map((name) => `test/${name}`),
  ...readdirSync('test/helpers')
    .filter((name) => name.endsWith('.integration.test.ts'))
    .map((name) => `test/helpers/${name}`)
];

describe('integration partition', () => {
  it('lists only existing, unique integration files', () => {
    expect(new Set(PARALLEL_INTEGRATION_FILES).size).toBe(PARALLEL_INTEGRATION_FILES.length);
    expect(integrationFiles).toEqual(expect.arrayContaining([...PARALLEL_INTEGRATION_FILES]));
  });

  it('never marks cron, port, rating-projection, statistics or race suites parallel-safe', () => {
    const unsafe = PARALLEL_INTEGRATION_FILES.filter((file) =>
      /cutoff|oauth|rating\.(races|backfill|projection)|statistics\.(races|projection|schema)|races/.test(
        file
      )
    );
    expect(unsafe).toEqual([]);
  });
});

const DDL_PATTERN =
  /disable\s+trigger|enable\s+trigger|session_replication_role|alter\s+table[^;'`]*trigger/i;
const DDL_HELPER_MODULES = [
  'provisional-player-fixtures',
  'match-management-fixtures',
  'match-add-player-fixtures',
  'match-registration-sql'
];

function resolveImport(from: string, specifier: string): string | undefined {
  const base = resolve(dirname(from), specifier);
  return [`${base}.ts`, base, `${base}/index.ts`].find(
    (candidate) => candidate.endsWith('.ts') && existsSync(candidate)
  );
}

function transitiveSources(entry: string): string[] {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(
      /from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]/g
    )) {
      const specifier = match[1] ?? match[2];
      const resolved = specifier ? resolveImport(file, specifier) : undefined;
      if (resolved) visit(resolved);
    }
  };
  visit(resolve(entry));
  return [...seen];
}

describe('parallel partition DDL-free contract', () => {
  it.each([...PARALLEL_INTEGRATION_FILES])(
    '%s has no trigger DDL in its transitive test imports',
    (file) => {
      const sources = transitiveSources(file);
      const ddlModules = sources.filter((source) => DDL_PATTERN.test(readFileSync(source, 'utf8')));
      const helperImports = sources.filter((source) =>
        DDL_HELPER_MODULES.some((helper) => source.endsWith(`/${helper}.ts`))
      );
      expect(ddlModules.map((source) => relative(process.cwd(), source))).toEqual([]);
      expect(helperImports.map((source) => relative(process.cwd(), source))).toEqual([]);
    }
  );
});

describe('phaseArgs', () => {
  it('suffixes the JSON report path per phase and keeps other args', () => {
    expect(
      phaseArgs(['--outputFile.json=artifacts/r.json', '--reporter=json', 'a'], 'serial')
    ).toEqual(['--outputFile.json=artifacts/r.serial.json', '--reporter=json', 'a']);
  });

  it('suffixes the two-argument report path form', () => {
    expect(phaseArgs(['--outputFile.json', 'r.json'], 'parallel')).toEqual([
      '--outputFile.json',
      'r.parallel.json'
    ]);
  });
});

describe('fileFilters', () => {
  it('skips the separate value of known options', () => {
    expect(fileFilters(['--reporter', 'basic', 'test/a.integration.test.ts', '-t', 'x'])).toEqual([
      'test/a.integration.test.ts'
    ]);
    expect(fileFilters(['--reporter', 'basic'])).toEqual([]);
    expect(fileFilters(['--reporter=basic', 'a'])).toEqual(['a']);
  });
});

// .github/workflows/ci.yml decides whether the populated-upgrade harness runs from
// `git diff --name-only --no-renames $BASE_SHA HEAD`; this pins the diff semantics it relies on.
describe('populated-upgrade path gate diff semantics', () => {
  it('lists both rename endpoints only with --no-renames', () => {
    const repo = mkdtempSync(resolve(tmpdir(), 'rename-gate-'));
    const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
    try {
      git('init', '-q');
      git('config', 'user.email', 'test@example.com');
      git('config', 'user.name', 'Test');
      git('config', 'commit.gpgsign', 'false');
      mkdirSync(resolve(repo, 'supabase/migrations'), { recursive: true });
      writeFileSync(resolve(repo, 'supabase/migrations/001_init.sql'), 'select 1;\n'.repeat(20));
      git('add', '.');
      git('commit', '-q', '-m', 'base');
      const base = git('rev-parse', 'HEAD').trim();
      mkdirSync(resolve(repo, 'docs'));
      renameSync(
        resolve(repo, 'supabase/migrations/001_init.sql'),
        resolve(repo, 'docs/001_init.sql')
      );
      git('add', '-A');
      git('commit', '-q', '-m', 'move out of watched path');

      const lines = (...flags: string[]) =>
        git('diff', '--name-only', ...flags, base, 'HEAD')
          .trim()
          .split('\n');
      expect(lines()).toEqual(['docs/001_init.sql']);
      expect(lines('--no-renames')).toEqual([
        'docs/001_init.sql',
        'supabase/migrations/001_init.sql'
      ]);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('keeps --no-renames in the workflow gate', () => {
    expect(readFileSync('.github/workflows/ci.yml', 'utf8')).toContain(
      'git diff --name-only --no-renames "$BASE_SHA" HEAD'
    );
  });
});

describe('e2e build env contract', () => {
  it('derives the webServer env from the shared module the gate build also uses', () => {
    const config = readFileSync('playwright.config.ts', 'utf8');
    const gate = readFileSync('scripts/complete-check.mjs', 'utf8');
    expect(config).toMatch(/from '\.\/scripts\/e2e-build-env\.mjs'/);
    // The config initializes the authoritative test tuple before workers and builds the webServer env from it.
    expect(config).toContain('ensureTestStackEnv(');
    expect(config).toContain('e2eBuildEnv(testEnv)');
    // The gate must fail closed on an unresolvable test stack, never build keyless or against dev.
    expect(gate).toMatch(/from '\.\/e2e-build-env\.mjs'/);
    expect(gate).toContain('resolveTestBuildEnv(');
    for (const source of [config, gate]) expect(source).toContain('e2eBuildEnv(');
    expect(config).not.toContain('CLOUDFLARE_INCLUDE_PROCESS_ENV');
    expect(gate).not.toContain('CLOUDFLARE_INCLUDE_PROCESS_ENV');
  });

  it('adds the e2e-mode build flag, the public pair and the key only when a tuple exists', () => {
    expect(e2eBuildEnv(TEST_TUPLE)).toEqual({
      E2E_BUILD: 'true',
      APP_ORIGIN: 'http://127.0.0.1:4173',
      VITE_SUPABASE_URL: 'http://127.0.0.1:55421',
      VITE_SUPABASE_PUBLISHABLE_KEY: TEST_TUPLE.VITE_SUPABASE_PUBLISHABLE_KEY,
      SUPABASE_SERVICE_ROLE_KEY: TEST_TUPLE.SUPABASE_SERVICE_ROLE_KEY,
      // Blanked so the build cannot bake the database password.
      DATABASE_URL: '',
      INTEGRATION_SUPABASE_DB_URL: '',
      WEB_PUSH_ENABLED: 'true',
      WEB_PUSH_VAPID_PUBLIC_KEY: expect.stringMatching(/^[A-Za-z0-9_-]{87}$/),
      WEB_PUSH_VAPID_KEY_ID: 'e2e-test'
    });
    expect(e2eBuildEnv(undefined)).toEqual({});
  });

  // PAF-202: the preview must use only the test bindings, never a developer's .dev.vars. In plugin v2
  // the e2e config mode takes its text bindings from this env and its one declared secret from the
  // root .dev.vars.e2e, which vite preview reads before .dev.vars.
  it('writes only the test service-role key to the root .dev.vars.e2e for an E2E build', () => {
    const write = vi.fn<(path: string, content: string) => void>();
    const remove = vi.fn<(path: string) => void>();
    const env = e2eBuildEnv(TEST_TUPLE);
    writeE2ePreviewVars({ ...env, UNRELATED_DEV_SECRET: 'must-not-be-copied' }, write, remove);
    expect(remove).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledExactlyOnceWith(
      '.dev.vars.e2e',
      'SUPABASE_SERVICE_ROLE_KEY=' + TEST_TUPLE.SUPABASE_SERVICE_ROLE_KEY + '\n'
    );
  });

  it('removes a leftover .dev.vars.e2e on any other build instead of vouching for it', () => {
    const write = vi.fn<(path: string, content: string) => void>();
    const remove = vi.fn<(path: string) => void>();
    writeE2ePreviewVars({}, write, remove);
    writeE2ePreviewVars({ ...TEST_TUPLE, APP_ORIGIN: 'http://127.0.0.1:3000' }, write, remove);
    writeE2ePreviewVars({ ...e2eBuildEnv(TEST_TUPLE), E2E_BUILD: 'false' }, write, remove);
    expect(write).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledTimes(3);
    expect(remove).toHaveBeenCalledWith('.dev.vars.e2e');
  });

  it('refuses an E2E build without a test service-role key', () => {
    const { SUPABASE_SERVICE_ROLE_KEY: _key, ...keyless } = e2eBuildEnv(TEST_TUPLE);
    expect(() => writeE2ePreviewVars(keyless, vi.fn(), vi.fn())).toThrow(/service-role key/);
  });

  // CI builds once with no secret; each E2E lane writes .dev.vars.e2e afterwards (ci-test-env provision-e2e).
  it('lets only an explicitly keyless E2E build skip the key file, and clears any leftover', () => {
    const { SUPABASE_SERVICE_ROLE_KEY: _key, ...keyless } = e2eBuildEnv(TEST_TUPLE);
    const write = vi.fn<(path: string, content: string) => void>();
    const remove = vi.fn<(path: string) => void>();
    writeE2ePreviewVars({ ...keyless, E2E_BUILD_KEYLESS: 'true' }, write, remove);
    expect(write).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledExactlyOnceWith('.dev.vars.e2e');
  });

  it('builds e2e through the e2e config mode and keeps the key file out of git', () => {
    expect(readFileSync('vite.config.ts', 'utf8')).toMatch(
      /E2E_BUILD === 'true'[\s\S]*mode: 'e2e'/
    );
    expect(readFileSync('.gitignore', 'utf8')).toMatch(/^\.dev\.vars\.\*$/m);
    expect(E2E_DEV_VARS_FILE).toBe('.dev.vars.e2e');
  });

  it('resolves the tuple from the pinned test status, replacing a mismatching inherited key', () => {
    const exec = vi.fn<(...args: unknown[]) => string>(() => testStatusOutput());
    const env: Record<string, string | undefined> = {
      SUPABASE_SERVICE_ROLE_KEY: 'inherited-dev-key',
      VITE_SUPABASE_URL: 'http://127.0.0.1:55321'
    };
    expect(resolveTestBuildEnv(env, exec)).toEqual({ tuple: TEST_TUPLE });
    expect(env).toMatchObject(TEST_TUPLE);
    expect(exec.mock.calls[0]?.[1]).toEqual([
      'exec',
      'supabase',
      '--workdir',
      expect.stringMatching(/test\/stack$/),
      'status',
      '-o',
      'env'
    ]);
  });

  it('reports the failure instead of building keyless, and requireTestBuildEnv throws it', () => {
    const failing = () => {
      throw Object.assign(new Error('exit 1'), { stderr: 'docker daemon not running\n' });
    };
    const env: Record<string, string | undefined> = { SUPABASE_SERVICE_ROLE_KEY: 'k' };
    expect(resolveTestBuildEnv(env, failing).reason).toContain('pnpm test:stack:up');
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBe('k');
    expect(() => requireTestBuildEnv({}, failing)).toThrow(/test Supabase stack/);
    expect(() => requireTestBuildEnv({}, failing)).toThrow(/never used/);
    expect(
      resolveTestBuildEnv({}, () => testStatusOutput({ SERVICE_ROLE_KEY: null })).reason
    ).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(
      resolveTestBuildEnv({}, () => testStatusOutput({ API_URL: 'http://127.0.0.1:55321' })).reason
    ).toContain('VITE_SUPABASE_URL');
  });
});

describe('excludeArgs', () => {
  it('collects both --exclude forms and nothing else', () => {
    expect(
      excludeArgs(['a.test.ts', '--exclude=b', '--exclude', 'c', '--reporter', 'basic'])
    ).toEqual(['--exclude=b', '--exclude', 'c']);
  });
});

describe('runIntegration', () => {
  it('runs the parallel phase before the serial phase with phase env', () => {
    const { calls, run } = recorder();
    expect(runIntegration({ resolveTestEnv: stubTestEnv, args: [], env: {}, run })).toBe(0);
    expect(calls.map((call) => call.env.INTEGRATION_PHASE)).toEqual(['parallel', 'serial']);
  });

  it('runs one phase-less invocation for the serial rollback', () => {
    const { calls, run } = recorder();
    runIntegration({
      resolveTestEnv: stubTestEnv,
      args: [],
      env: { INTEGRATION_SERIAL: '1', INTEGRATION_PHASE: 'parallel' },
      run
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.env.INTEGRATION_PHASE).toBeUndefined();
  });

  it('forwards filters, tolerates empty phases for filters and keeps per-phase reports', () => {
    const { calls, run } = recorder();
    runIntegration({
      resolveTestEnv: stubTestEnv,
      args: ['test/a.integration.test.ts', '--outputFile.json=o.json'],
      env: {},
      run
    });
    expect(calls[0]?.args).toEqual(
      expect.arrayContaining([
        '--passWithNoTests',
        'test/a.integration.test.ts',
        '--outputFile.json=o.parallel.json'
      ])
    );
    expect(calls[1]?.args).toContain('--outputFile.json=o.serial.json');
  });

  it('does not tolerate empty runs without filters', () => {
    const { calls, run } = recorder();
    runIntegration({ resolveTestEnv: stubTestEnv, args: ['--reporter=default'], env: {}, run });
    expect(calls[0]?.args).not.toContain('--passWithNoTests');
  });

  it('treats a separate option value as no filter', () => {
    const { calls, run } = recorder();
    const countFiles = vi.fn<() => number>(() => 0);
    expect(
      runIntegration({
        resolveTestEnv: stubTestEnv,
        args: ['--reporter', 'basic'],
        env: {},
        run,
        countFiles
      })
    ).toBe(0);
    expect(countFiles).not.toHaveBeenCalled();
    expect(calls).toHaveLength(2);
    expect(calls[0]?.args).not.toContain('--passWithNoTests');
  });

  it('fails without running vitest when the filters match no file in any phase', () => {
    const { calls, run } = recorder();
    const countFiles = vi.fn<() => number>(() => 0);
    expect(
      runIntegration({
        resolveTestEnv: stubTestEnv,
        args: ['test/nope.test.ts'],
        env: {},
        run,
        countFiles
      })
    ).toBe(1);
    expect(countFiles).toHaveBeenCalledTimes(2);
    expect(calls).toEqual([]);
  });

  it.each([
    ['equals form', ['--exclude=test/a.test.ts']],
    ['separate form', ['--exclude', 'test/a.test.ts']]
  ])('counts matches with the excludes the real runs receive (%s)', (_label, exclude) => {
    const { calls, run } = recorder();
    const countFiles = vi.fn<
      (env: Record<string, string | undefined>, selection: string[]) => number
    >((_env, selection) => (selection.some((arg) => arg.includes('--exclude')) ? 0 : 1));
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    try {
      expect(
        runIntegration({
          resolveTestEnv: stubTestEnv,
          args: ['test/a.test.ts', ...exclude],
          env: {},
          run,
          countFiles
        })
      ).toBe(1);
      expect(String(write.mock.calls[0]?.[0])).toContain('no integration test file matches');
    } finally {
      write.mockRestore();
    }
    expect(countFiles.mock.calls[0]?.[1]).toEqual(['test/a.test.ts', ...exclude]);
    expect(calls).toEqual([]);
  });

  it('passes when only one phase matches the filters', () => {
    const { calls, run } = recorder();
    const countFiles = (env: Record<string, string | undefined>) =>
      env.INTEGRATION_PHASE === 'serial' ? 1 : 0;
    expect(
      runIntegration({
        resolveTestEnv: stubTestEnv,
        args: ['test/a.test.ts'],
        env: {},
        run,
        countFiles
      })
    ).toBe(0);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.args).toContain('--passWithNoTests');
  });

  it('still runs when the match listing is unavailable', () => {
    const { calls, run } = recorder();
    expect(
      runIntegration({
        resolveTestEnv: stubTestEnv,
        args: ['test/a.test.ts'],
        env: {},
        run,
        countFiles: () => undefined
      })
    ).toBe(0);
    expect(calls).toHaveLength(2);
  });

  it.each(['parallel', 'serial'])(
    'runs only the %s phase when INTEGRATION_PHASE selects it',
    (phase) => {
      const { calls, run } = recorder();
      expect(
        runIntegration({
          resolveTestEnv: stubTestEnv,
          args: [],
          env: { INTEGRATION_PHASE: phase },
          run
        })
      ).toBe(0);
      expect(calls.map((call) => call.env.INTEGRATION_PHASE)).toEqual([phase]);
    }
  );

  it('rejects an invalid INTEGRATION_PHASE listing the valid values', () => {
    const { calls, run } = recorder();
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    try {
      expect(
        runIntegration({
          resolveTestEnv: stubTestEnv,
          args: [],
          env: { INTEGRATION_PHASE: 'bogus' },
          run
        })
      ).toBe(2);
      expect(String(write.mock.calls[0]?.[0])).toContain('parallel, serial');
    } finally {
      write.mockRestore();
    }
    expect(calls).toEqual([]);
  });

  it('runs both phases after a failure and returns the first failing status', () => {
    const { calls, run } = recorder([3, 1]);
    expect(runIntegration({ resolveTestEnv: stubTestEnv, args: [], env: {}, run })).toBe(3);
    expect(calls).toHaveLength(2);
  });
});

const LOCAL_URL = `postgresql://postgres:s3cr3t-pw@127.0.0.1:${LOCAL_DB_PORT}/${LOCAL_DB_NAME}`;

describe('integration DB URL handoff', () => {
  it('keeps the expected port equal to the [db] port in the TEST stack config, not the dev one', () => {
    const config = readFileSync(resolve(__dirname, '../test/stack/supabase/config.toml'), 'utf8');
    expect(/^\[db\]\s*\nport = (\d+)/m.exec(config)?.[1]).toBe(LOCAL_DB_PORT);
    expect(LOCAL_DB_PORT).toBe('55422');
  });

  it('uses a private name that cannot reach browser bundles', () => {
    expect(INTEGRATION_DB_URL_ENV).not.toMatch(/^VITE_/);
  });

  it.each([
    LOCAL_URL,
    `postgres://u:p@localhost:${LOCAL_DB_PORT}/${LOCAL_DB_NAME}`,
    `postgresql://u:p@[::1]:${LOCAL_DB_PORT}/${LOCAL_DB_NAME}`
  ])('accepts the local Supabase URL %#', (value) => {
    expect(assertHandoffDatabaseUrl(value)).toBe(value);
  });

  it.each([
    ['malformed', 'not a url with s3cr3t-pw'],
    ['empty', ''],
    ['non-PostgreSQL', `http://u:s3cr3t-pw@127.0.0.1:${LOCAL_DB_PORT}/${LOCAL_DB_NAME}`],
    ['non-loopback', `postgresql://u:s3cr3t-pw@db.example.com:${LOCAL_DB_PORT}/${LOCAL_DB_NAME}`],
    ['wrong port', `postgresql://u:s3cr3t-pw@127.0.0.1:5432/${LOCAL_DB_NAME}`],
    ['missing port', `postgresql://u:s3cr3t-pw@127.0.0.1/${LOCAL_DB_NAME}`],
    [
      'connection parameter override',
      `postgresql://u:s3cr3t-pw@127.0.0.1:${LOCAL_DB_PORT}/${LOCAL_DB_NAME}?host=remote.example`
    ],
    ['wrong database', `postgresql://u:s3cr3t-pw@127.0.0.1:${LOCAL_DB_PORT}/other`]
  ])('fails closed on a %s value without echoing it', (_label, value) => {
    let message = '';
    try {
      assertHandoffDatabaseUrl(value);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain(INTEGRATION_DB_URL_ENV);
    expect(message).not.toContain('s3cr3t-pw');
    expect(message).not.toContain(value || '\0');
  });

  it('accepts a stack-B handoff only when TEST_STACK=b and vice versa', () => {
    const B_URL = 'postgresql://postgres:s3cr3t-pw@127.0.0.1:55522/postgres';
    expect(assertHandoffDatabaseUrl(B_URL, { TEST_STACK: 'b' })).toBe(B_URL);
    expect(() => assertHandoffDatabaseUrl(B_URL, {})).toThrow(/test Supabase database port/);
    expect(() => assertHandoffDatabaseUrl(LOCAL_URL, { TEST_STACK: 'b' })).toThrow(
      /test Supabase database port/
    );
    expect(handoffDatabaseUrl({ [INTEGRATION_DB_URL_ENV]: B_URL, TEST_STACK: 'b' })).toBe(B_URL);
    const exec = vi.fn<() => string>(() => testStatusOutputFor('b', { DB_URL: B_URL }));
    expect(discoverTestDatabaseUrl({ TEST_STACK: 'b' }, exec)).toBe(B_URL);
  });

  it('reads the variable, treats absence as standalone and an empty value as invalid', () => {
    expect(handoffDatabaseUrl({ [INTEGRATION_DB_URL_ENV]: LOCAL_URL })).toBe(LOCAL_URL);
    expect(handoffDatabaseUrl({})).toBeUndefined();
    expect(() => handoffDatabaseUrl({ [INTEGRATION_DB_URL_ENV]: '' })).toThrow(/is empty/);
  });

  it('resolves the launcher URL from the test stack status output', () => {
    const exec = vi.fn<() => string>(() => testStatusOutput({ DB_URL: LOCAL_URL }));
    expect(resolveLocalDatabaseUrl(exec)).toBe(LOCAL_URL);
    expect(exec).toHaveBeenCalledOnce();
  });

  it('discovers via the handoff first, then the test status, never root-CLI discovery', () => {
    const exec = vi.fn<() => string>(() => testStatusOutput({ DB_URL: LOCAL_URL }));
    expect(discoverTestDatabaseUrl({ [INTEGRATION_DB_URL_ENV]: LOCAL_URL }, exec)).toBe(LOCAL_URL);
    expect(exec).not.toHaveBeenCalled();
    expect(discoverTestDatabaseUrl({}, exec)).toBe(LOCAL_URL);
    expect(exec).toHaveBeenCalledOnce();
  });

  it.each([
    [
      'status fails',
      () => {
        throw new Error('status failed');
      }
    ],
    ['no DB_URL', () => testStatusOutput({ DB_URL: null })],
    [
      'dev database port',
      () => testStatusOutput({ DB_URL: 'postgresql://u:p@127.0.0.1:55322/postgres' })
    ]
  ])('hard-fails the launcher URL when %s (no weaker discovery)', (_label, exec) => {
    expect(() => resolveLocalDatabaseUrl(exec)).toThrow(/Supabase stack|DATABASE_URL/);
  });

  it.each([
    ['non-loopback host', 'postgresql://u:s3cr3t-pw@db.example.com:55422/postgres'],
    ['wrong port', 'postgresql://u:s3cr3t-pw@127.0.0.1:5432/postgres'],
    ['wrong database', `postgresql://u:s3cr3t-pw@127.0.0.1:${LOCAL_DB_PORT}/other`],
    ['empty value', ''],
    [
      'host override query',
      `postgresql://u:s3cr3t-pw@127.0.0.1:${LOCAL_DB_PORT}/postgres?host=evil`
    ]
  ])('throws a secret-free error when the resolved URL has a %s', (_label, value) => {
    let message = '';
    try {
      resolveLocalDatabaseUrl(() => testStatusOutput({ DB_URL: value }));
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/DATABASE_URL|INTEGRATION_SUPABASE_DB_URL/);
    expect(message).not.toContain('s3cr3t-pw');
    expect(message).not.toContain(value || '\0');
  });

  it.each([
    ['wrong port', 'postgresql://u:s3cr3t-pw@127.0.0.1:5432/postgres'],
    ['empty value', ''],
    [
      'host override query',
      `postgresql://u:s3cr3t-pw@127.0.0.1:${LOCAL_DB_PORT}/postgres?host=evil`
    ]
  ])('aborts the run before any child starts when the resolved URL has a %s', (_label, value) => {
    const { calls, run } = recorder();
    const countFiles = vi.fn<() => number>(() => 1);
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    try {
      const status = runIntegration({
        args: ['test/a.test.ts'],
        env: {},
        run,
        countFiles,
        resolveTestEnv: () => testEnvFromStatus(testStatusOutput({ DB_URL: value }))
      });
      expect(status).toBe(2);
      const output = write.mock.calls.map(([chunk]) => String(chunk)).join('');
      expect(output).toContain('aborting');
      expect(output).toContain('DATABASE_URL');
      expect(output).not.toContain('s3cr3t-pw');
      expect(output).not.toContain(value || '\0');
    } finally {
      write.mockRestore();
    }
    expect(calls).toHaveLength(0);
    expect(countFiles).not.toHaveBeenCalled();
  });

  it('aborts without starting any child when the test stack is unavailable (no fallback)', () => {
    const { calls, run } = recorder();
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    try {
      const status = runIntegration({
        args: [],
        env: { VITE_SUPABASE_URL: 'http://127.0.0.1:55321', [INTEGRATION_DB_URL_ENV]: LOCAL_URL },
        run,
        resolveTestEnv: () => {
          throw new Error('Test Supabase stack is unavailable. Run pnpm test:stack:up first.');
        }
      });
      expect(status).toBe(2);
      expect(write.mock.calls.map(([chunk]) => String(chunk)).join('')).toContain('test:stack:up');
    } finally {
      write.mockRestore();
    }
    expect(calls).toHaveLength(0);
  });

  it('hands the whole test tuple to every phase and the file count, replacing every inherited dev value', () => {
    const { calls, run } = recorder();
    const countFiles = vi.fn<(env: Record<string, string | undefined>) => number>(() => 1);
    runIntegration({
      args: ['test/a.test.ts'],
      env: {
        [INTEGRATION_DB_URL_ENV]: 'stale',
        VITE_SUPABASE_URL: 'http://127.0.0.1:55321',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'dev-key',
        DATABASE_URL: 'postgresql://postgres:dev@127.0.0.1:55322/postgres',
        SUPABASE_SERVICE_ROLE_KEY: 'dev-service',
        UNRELATED: 'kept'
      },
      run,
      countFiles,
      resolveTestEnv: stubTestEnv
    });
    for (const call of calls) expect(call.env).toMatchObject({ ...TEST_TUPLE, UNRELATED: 'kept' });
    expect(countFiles.mock.calls[0]?.[0]).toMatchObject(TEST_TUPLE);
  });

  it('resolves once per run and never passes the tuple as an argument', () => {
    const { calls, run } = recorder();
    const resolveTestEnv = vi.fn<() => typeof TEST_TUPLE>(() => TEST_TUPLE);
    runIntegration({ args: [], env: {}, run, resolveTestEnv });
    expect(resolveTestEnv).toHaveBeenCalledOnce();
    expect(JSON.stringify(calls.map((call) => call.args))).not.toContain('fake-db-pw');
  });

  it('resolves the stack TEST_STACK selects (default A) and passes TEST_STACK to its children', () => {
    const stacks: unknown[] = [];
    const resolveTestEnv = (_exec: unknown, stack: unknown) => {
      stacks.push(stack);
      return TEST_TUPLE;
    };
    const { calls, run } = recorder();
    runIntegration({ args: [], env: {}, run, resolveTestEnv });
    runIntegration({ args: [], env: { TEST_STACK: 'b' }, run, resolveTestEnv });
    expect(stacks).toEqual(['a', 'b']);
    expect(calls.at(-1)?.env.TEST_STACK).toBe('b');
    const rejected = recorder();
    expect(
      runIntegration({ args: [], env: { TEST_STACK: 'z' }, run: rejected.run, resolveTestEnv })
    ).toBe(2);
    expect(rejected.calls).toHaveLength(0);
  });

  describe('mode selection', () => {
    const up = () => ({ available: true, reason: '' });
    const down =
      (reason = 'stack B is not running') =>
      () => ({ available: false, reason });
    const plan = (
      args: string[],
      env: Record<string, string | undefined>,
      probeB: () => { available: boolean; reason: string }
    ) => {
      const probe = vi.fn<() => { available: boolean; reason: string }>(probeB);
      return { result: planIntegrationRun({ args, env, probeB: probe }), probe };
    };

    it('local, no args, B healthy: two stacks', () => {
      expect(plan([], {}, up).result).toEqual({ mode: 'two' });
    });

    it.each([
      ['not set up', 'stack B is not set up'],
      ['down', 'stack B is not running'],
      ['locked', 'Test stack B (padel-friend-test-b) is in use by pid 9']
    ])('local, B %s: single on A with the exact notice', (_label, reason) => {
      expect(plan([], {}, down(reason)).result).toEqual({
        mode: 'single',
        notice: `stack B unavailable (${reason}); running integration on stack A only. Set up stack B: pnpm test:stack:up --stack=b (INITIAL_SETUP.md).`
      });
    });

    it('any argument keeps the single path and never probes (CI --shard + reporter args included)', () => {
      for (const args of [
        ['--shard=2/4', '--reporter=default', '--reporter=json', '--outputFile.json=r.json'],
        ['test/matches.integration.test.ts']
      ]) {
        const { result, probe } = plan(args, { CI: 'true', INTEGRATION_HEAVY: 'skip' }, up);
        expect(result).toEqual({ mode: 'single' });
        expect(probe).not.toHaveBeenCalled();
        expect(plan(args, {}, up).result).toEqual({ mode: 'single' });
      }
    });

    it('CI without arguments is single, silent and never probes', () => {
      const { result, probe } = plan([], { CI: 'true' }, up);
      expect(result).toEqual({ mode: 'single' });
      expect(probe).not.toHaveBeenCalled();
    });

    it('INTEGRATION_STACKS=1 forces single without probing', () => {
      const { result, probe } = plan([], { INTEGRATION_STACKS: '1' }, up);
      expect(result).toEqual({ mode: 'single' });
      expect(probe).not.toHaveBeenCalled();
    });

    it('INTEGRATION_STACKS=2 requires two stacks: refuses arguments, an unavailable B and bad values', () => {
      expect(plan([], { INTEGRATION_STACKS: '2' }, up).result).toEqual({ mode: 'two' });
      expect(plan([], { INTEGRATION_STACKS: '2', CI: 'true' }, up).result).toEqual({
        mode: 'two'
      });
      const withArgs = plan(['x.test.ts'], { INTEGRATION_STACKS: '2' }, up).result;
      expect(withArgs).toMatchObject({ mode: 'error', exitCode: 2 });
      expect(withArgs.message).toContain('drop the arguments');
      const unavailable = plan([], { INTEGRATION_STACKS: '2' }, down()).result;
      expect(unavailable).toMatchObject({ mode: 'error', exitCode: 2 });
      expect(unavailable.message).toContain('stack B is not running');
      expect(plan([], { INTEGRATION_STACKS: 'bogus' }, up).result).toMatchObject({
        mode: 'error',
        exitCode: 2
      });
    });

    it('a pinned phase or an explicit TEST_STACK is a partial run: single, silent', () => {
      expect(plan([], { INTEGRATION_PHASE: 'serial' }, up).result).toEqual({ mode: 'single' });
      expect(plan([], { TEST_STACK: 'b' }, up).result).toEqual({ mode: 'single' });
      // The serial rollback still covers the whole suite.
      expect(plan([], { INTEGRATION_SERIAL: '1', INTEGRATION_PHASE: 'serial' }, up).result).toEqual(
        {
          mode: 'two'
        }
      );
    });

    it('probes B: set up, healthy and unlocked', () => {
      const ok = {
        stackSetUp: () => true,
        resolve: () => ({}),
        acquireLocks: () => ({ release: () => {} })
      };
      expect(probeStackB(ok)).toEqual({ available: true, reason: '' });
      expect(probeStackB({ ...ok, stackSetUp: () => false })).toEqual({
        available: false,
        reason: 'stack B is not set up'
      });
      expect(
        probeStackB({
          ...ok,
          resolve: () => {
            throw new Error('down');
          }
        })
      ).toEqual({ available: false, reason: 'stack B is not running' });
      expect(
        probeStackB({
          ...ok,
          acquireLocks: () => {
            throw new Error('Test stack B is in use by pid 1');
          }
        })
      ).toEqual({ available: false, reason: 'Test stack B is in use by pid 1' });
    });

    it('mainIntegration dispatches: single keeps args, two launches the two-stack runner', async () => {
      const runSingle = vi.fn<(options: unknown) => number>(() => 0);
      const runTwoStack = vi.fn<(options: unknown) => Promise<number>>(async () => 7);
      expect(
        await mainIntegration({
          args: ['--shard=1/4'],
          env: {},
          probeB: up,
          runSingle,
          runTwoStack
        })
      ).toBe(0);
      expect(runSingle).toHaveBeenCalledWith({ args: ['--shard=1/4'], env: {} });
      expect(runTwoStack).not.toHaveBeenCalled();
      expect(await mainIntegration({ args: [], env: {}, probeB: up, runSingle, runTwoStack })).toBe(
        7
      );
      expect(runTwoStack).toHaveBeenCalledOnce();
    });

    it('mainIntegration exits with the plan error and prints the fallback notice once', async () => {
      const written: string[] = [];
      const write = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
        written.push(String(chunk));
        return true;
      });
      try {
        const runSingle = vi.fn<(options: unknown) => number>(() => 0);
        expect(await mainIntegration({ args: [], env: {}, probeB: down(), runSingle })).toBe(0);
        expect(
          await mainIntegration({ args: [], env: { INTEGRATION_STACKS: 'x' }, runSingle })
        ).toBe(2);
      } finally {
        write.mockRestore();
      }
      expect(written.filter((line) => line.includes('stack B unavailable'))).toHaveLength(1);
      expect(written.join('')).toContain('INTEGRATION_STACKS must be 1 or 2');
    });
  });

  describe('run lock', () => {
    const lock = (release = vi.fn<() => void>()) => ({
      release,
      acquireLocks: vi.fn<
        (
          stacks: string[],
          options: unknown
        ) => { release: () => void; childEnv: Record<string, string> }
      >(() => ({
        release,
        childEnv: { TEST_STACK_LOCK_OWNER: '1:owner' }
      }))
    });

    it('locks the selected stack, hands the owner token to the vitest children, then releases', () => {
      const { calls, run } = recorder();
      const { acquireLocks, release } = lock();
      expect(
        runLockedIntegration({
          args: [],
          env: { TEST_STACK: 'b' },
          run,
          acquireLocks,
          resolveTestEnv: stubTestEnv
        })
      ).toBe(0);
      expect(acquireLocks.mock.calls[0]?.[0]).toEqual(['b']);
      for (const call of calls) expect(call.env.TEST_STACK_LOCK_OWNER).toBe('1:owner');
      expect(release).toHaveBeenCalledOnce();
    });

    it('exits 2 with the holder reason and starts nothing when the stack is busy', () => {
      const { calls, run } = recorder();
      const written: string[] = [];
      const write = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
        written.push(String(chunk));
        return true;
      });
      try {
        const code = runLockedIntegration({
          args: [],
          env: {},
          run,
          resolveTestEnv: stubTestEnv,
          acquireLocks: () => {
            throw Object.assign(new Error('Test stack A is in use by pid 9'), { exitCode: 2 });
          }
        });
        expect(code).toBe(2);
      } finally {
        write.mockRestore();
      }
      expect(calls).toHaveLength(0);
      expect(written.join('')).toContain('in use by pid 9');
    });
  });
});
