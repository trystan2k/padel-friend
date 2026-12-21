import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  approvedPending,
  type MigrationExec,
  type MigrationFS
} from '../scripts/production-migrations.mjs';
import type { GuardExec } from '../scripts/production-release-guard.mjs';
import {
  buildPreflightReport,
  main,
  sanitizeReport,
  type PreflightOptions
} from '../scripts/production-release-preflight.mjs';

vi.mock('node:child_process', () => ({
  spawnSync: vi.fn<() => never>(() => {
    throw new Error('Real executor forbidden');
  }),
  execFileSync: vi.fn<() => never>(() => {
    throw new Error('Real executor forbidden');
  })
}));

const PROJECT = 'nojecmdknaebczpfnfwa';
const ROOT = '/runner/production-migrations-fixture';
const SOURCE = '/checkout/supabase/migrations';
const NAMES = ['20261101090000_first.sql', '20261102090000_second.sql', '20261103090000_third.sql'];
const SHA = 'a'.repeat(40);
const OTHER_SHA = 'b'.repeat(40);
const CANARIES = ['canary-access-token', 'canary-db-password', 'canary-github-token'];
const NOISE = CANARIES.join(' ') + ' postgres://user:secret@private/db select 1 from secrets';
const LINKED = { kind: 'linked', project_ref: PROJECT, environment: 'production' };
const LOCAL = { kind: 'local', host: '127.0.0.1', port: 55322 };
const encoded = (value: object) => ({ status: 0, stdout: JSON.stringify(value), stderr: NOISE });
const bytes = (value: string) => Buffer.from(value);

type Entry = { type: 'file' | 'directory'; data: Uint8Array };

function fixture(applied = 1) {
  const entries = new Map<string, Entry>();
  const put = (file: string, value: string, type: Entry['type'] = 'file') =>
    entries.set(file, { type, data: bytes(value) });
  const fs: MigrationFS = {
    type: async (file) => {
      const entry = entries.get(file);
      if (!entry) throw new Error(NOISE);
      return entry.type;
    },
    exists: async (file) => entries.has(file),
    list: async (dir) =>
      [...entries.keys()]
        .filter((file) => path.dirname(file) === dir)
        .map((file) => path.basename(file)),
    read: async (file) => {
      const entry = entries.get(file);
      if (!entry) throw new Error(NOISE);
      return entry.data;
    },
    write: async (file, value) => {
      put(file, typeof value === 'string' ? value : Buffer.from(value).toString());
    },
    mkdir: async (dir) => {
      if (!entries.has(dir)) {
        put(dir, '', 'directory');
        await fs.mkdir(path.dirname(dir));
      }
    },
    mkdtemp: async () => {
      await fs.mkdir(ROOT);
      return ROOT;
    },
    remove: async (dir) => {
      for (const file of entries.keys())
        if (file === dir || file.startsWith(dir + '/')) entries.delete(file);
    }
  };
  for (const directory of ['/', '/checkout', '/checkout/supabase', SOURCE])
    put(directory, '', 'directory');
  NAMES.forEach((name, index) => put(SOURCE + '/' + name, `select ${index};\n`));

  const state = {
    applied,
    version: '3.7.0',
    linked: PROJECT,
    historyTarget: LINKED as object,
    pushTarget: LINKED as object,
    badHistory: false,
    reverse: false,
    gap: false,
    badPlan: false,
    seeds: [] as string[],
    roles: [] as string[],
    failCommand: '',
    head: SHA,
    tag: SHA,
    main: SHA
  };
  const trace: string[] = [];
  const exec = vi.fn<MigrationExec>((file, args) => {
    if (file !== 'pnpm' || args[0] !== 'exec' || args[1] !== 'supabase')
      throw new Error('Unexpected executor');
    const workdir = args.indexOf('--workdir');
    const command = args.slice(2, workdir === -1 ? undefined : workdir).join(' ');
    trace.push(command);
    if (command === state.failCommand) return { status: 17, stdout: NOISE, stderr: NOISE };
    if (command === '--version') return { status: 0, stdout: state.version + '\n', stderr: NOISE };
    if (command.startsWith('link ')) {
      put(ROOT + '/supabase/.temp', '', 'directory');
      put(ROOT + '/supabase/.temp/project-ref', state.linked);
      put(ROOT + '/supabase/.temp/linked-project.json', JSON.stringify({ ref: state.linked }));
      return encoded({ project_ref: state.linked, message: '' });
    }
    if (command === 'migration list --remote') {
      const migrations = NAMES.map((name, index) => ({
        local: name.slice(0, 14),
        remote: index < state.applied ? name.slice(0, 14) : '',
        time: '2026-11-01 09:00:00'
      }));
      if (state.badHistory) migrations.push({ local: '', remote: '20261199090000', time: '' });
      if (state.reverse) migrations.reverse();
      if (state.gap) {
        migrations[1]!.remote = '';
        migrations[2]!.remote = NAMES[2]!.slice(0, 14);
      }
      return encoded({ message: 'Migrations listed', target: state.historyTarget, migrations });
    }
    if (command.startsWith('db push ')) {
      const pending = NAMES.slice(state.applied);
      return encoded({
        upToDate: pending.length === 0,
        dryRun: command.includes('--dry-run'),
        migrations: state.badPlan ? ['20261199090000_unknown.sql'] : pending,
        seeds: state.seeds,
        roles: state.roles,
        message: 'ok',
        target: state.pushTarget
      });
    }
    throw new Error('Unexpected command');
  });
  const fetch = vi.fn<PreflightOptions['fetch']>(async () => ({
    ok: true,
    json: async () => ({
      ref: PROJECT,
      status: 'ACTIVE_HEALTHY',
      database: { host: `db.${PROJECT}.supabase.co` }
    })
  }));
  const git = vi.fn<GuardExec>((_file, args) => {
    const command = args.join(' ');
    if (command === 'rev-parse --verify HEAD^{commit}') return state.head;
    const tag = /^ls-remote --exit-code origin refs\/tags\/(\S+) refs\/tags\/\S+\^\{\}$/.exec(
      command
    )?.[1];
    if (tag) return `${state.tag}\trefs/tags/${tag}\n`;
    if (command === 'ls-remote --exit-code origin refs/heads/main')
      return `${state.main}\trefs/heads/main\n`;
    throw new Error('Unexpected git command');
  });
  const options: Omit<PreflightOptions, 'out' | 'append'> = {
    env: {
      PATH: '/fake/bin',
      SUPABASE_ACCESS_TOKEN: CANARIES[0],
      SUPABASE_DB_PASSWORD: CANARIES[1],
      GITHUB_TOKEN: CANARIES[2],
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_RUN_ID: '123456',
      RELEASE_TAG: 'v0.4.0',
      GITHUB_STEP_SUMMARY: '/summary'
    },
    checkout: '/checkout',
    runnerTemp: '/runner',
    fs,
    exec,
    fetch,
    git
  };
  return { options, entries, state, trace, exec, fetch, git };
}

const marker = (markdown: string) => /^Approved-pending: .*$/m.exec(markdown)?.[0];
const versionsOf = (names: string[]) => names.map((name) => ({ version: name.slice(0, 14) }));

beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Real fetch forbidden'));
});
afterEach(() => {
  const leaked =
    vi.mocked(spawnSync).mock.calls.length > 0 ||
    vi.mocked(execFileSync).mock.calls.length > 0 ||
    vi.mocked(globalThis.fetch).mock.calls.length > 0;
  vi.restoreAllMocks();
  if (leaked) throw new Error('Default IO reached; injectable boundary violated');
});

describe('production release preflight report', () => {
  it.each([
    [0, 3],
    [1, 2],
    [2, 1]
  ])(
    'reports the true pending suffix and an exact marker (applied=%i pending=%i)',
    async (applied, pending) => {
      const f = fixture(applied);
      const result = await buildPreflightReport(f.options);
      const expected = NAMES.slice(applied);
      expect(result.ok).toBe(true);
      expect(result.markdown).toContain('Verdict: FRESH');
      expect(result.markdown).toContain('Tag: v0.4.0');
      expect(result.markdown).toContain('Release SHA: ' + SHA);
      expect(result.markdown).toContain('Supabase CLI: 3.7.0');
      expect(result.markdown).toContain(`Applied migrations: ${applied} of 3`);
      expect(result.markdown).toContain(`Pending migrations: ${pending}`);
      for (const name of expected)
        expect(result.markdown).toContain(
          `- ${name}: https://github.com/owner/repo/blob/${SHA}/supabase/migrations/${name}`
        );
      for (const name of NAMES.slice(0, applied)) expect(result.markdown).not.toContain(name);
      expect(marker(result.markdown)).toBe(
        'Approved-pending: ' + expected.map((name) => name.slice(0, 14)).join(',')
      );
      expect(result.value).toBe(expected.map((name) => name.slice(0, 14)).join(','));
      expect(result.markdown).toContain(`Deploy job: Production v0.4.0 @ ${SHA}`);
      expect(result.markdown).toContain(
        'Deploy workflow: https://github.com/owner/repo/actions/workflows/release.yml'
      );
      expect(result.markdown).toContain(
        'Preflight run: https://github.com/owner/repo/actions/runs/123456'
      );
      // Round-trip: the deploy helper accepts exactly the proposed marker as the reviewed set.
      expect(approvedPending('x\n' + marker(result.markdown) + '\n', versionsOf(NAMES))).toEqual(
        expected.map((name) => name.slice(0, 14))
      );
      expect([...f.entries.keys()].filter((file) => file.startsWith(ROOT))).toEqual([]);
    }
  );

  it('proposes none for a no-op release', async () => {
    const f = fixture(3);
    const result = await buildPreflightReport(f.options);
    expect(result.ok).toBe(true);
    expect(marker(result.markdown)).toBe('Approved-pending: none');
    expect(result.markdown).toContain('No pending migrations: this is a no-op release');
    expect(approvedPending('Approved-pending: none', versionsOf(NAMES))).toEqual([]);
  });

  it('leaves the record value empty for a suffixed tag so the record job is skipped', async () => {
    const f = fixture();
    f.options.env.RELEASE_TAG = 'v0.4.0-rc.1';
    const result = await buildPreflightReport(f.options);
    expect(result.ok).toBe(true);
    expect(result.status).toBe('fresh');
    expect(result.pending).toBe(NAMES.slice(1).join(','));
    expect(result.value).toBe('');
    expect(result.markdown).not.toContain('### Record command');
    expect(result.markdown).not.toContain('record-approved-pending');
    expect(result.markdown).toContain(
      '2. No automatic marker for this tag (the script accepts plain vX.Y.Z only): record exactly this one line by hand before approving.'
    );
  });

  it('reports a stale tag before any Supabase call and fails', async () => {
    const f = fixture();
    f.state.main = OTHER_SHA;
    const result = await buildPreflightReport(f.options);
    expect(result.ok).toBe(false);
    expect(result.line).toBe('preflight: refs: stale release: main advanced');
    expect(result.markdown).toContain('Verdict: STALE');
    expect(result.markdown).toContain('Release SHA: ' + SHA);
    expect(result.markdown).not.toContain('Approved-pending');
    expect(f.exec).not.toHaveBeenCalled();
    expect(f.fetch).not.toHaveBeenCalled();
  });

  it.each([
    [
      'wrong CLI version',
      (f: ReturnType<typeof fixture>) => (f.state.version = '3.6.0'),
      'CLI version mismatch'
    ],
    [
      'local target on history',
      (f: ReturnType<typeof fixture>) => (f.state.historyTarget = LOCAL),
      'history: target mismatch'
    ],
    [
      'local target on dry-run',
      (f: ReturnType<typeof fixture>) => (f.state.pushTarget = LOCAL),
      'dry-run: target mismatch'
    ],
    [
      'link mismatch',
      (f: ReturnType<typeof fixture>) => (f.state.linked = 'abcdefghijklmnopqrst'),
      'link: linked project mismatch'
    ],
    [
      'remote-only history',
      (f: ReturnType<typeof fixture>) => (f.state.badHistory = true),
      'history: migration history inconsistent'
    ],
    [
      'reordered history',
      (f: ReturnType<typeof fixture>) => (f.state.reverse = true),
      'history: migration history inconsistent'
    ],
    [
      'gap in history',
      (f: ReturnType<typeof fixture>) => (f.state.gap = true),
      'history: migration history out of order'
    ],
    [
      'unexpected plan',
      (f: ReturnType<typeof fixture>) => (f.state.badPlan = true),
      'dry-run: unexpected migration plan'
    ],
    [
      'seeds in plan',
      (f: ReturnType<typeof fixture>) => (f.state.seeds = ['seed.sql']),
      'dry-run: unexpected seed plan'
    ],
    [
      'roles in plan',
      (f: ReturnType<typeof fixture>) => (f.state.roles = ['roles.sql']),
      'dry-run: unexpected role plan'
    ],
    [
      'CLI failure',
      (f: ReturnType<typeof fixture>) => (f.state.failCommand = 'migration list --remote'),
      'history: CLI exit 17'
    ]
  ])('fails closed with a fixed sanitized reason: %s', async (_name, arrange, reason) => {
    const f = fixture();
    arrange(f);
    const result = await buildPreflightReport(f.options);
    expect(result.ok).toBe(false);
    expect(result.line).toBe('preflight: ' + reason);
    expect(result.markdown).toContain('Verdict: FAILED');
    expect(result.markdown).not.toContain('Approved-pending');
    for (const secret of CANARIES) {
      expect(result.line).not.toContain(secret);
      expect(result.markdown).not.toContain(secret);
    }
    expect(result.markdown).not.toMatch(/postgres|select 1/i);
    expect([...f.entries.keys()].filter((file) => file.startsWith(ROOT))).toEqual([]);
  });

  it.each(['SUPABASE_ACCESS_TOKEN', 'SUPABASE_DB_PASSWORD'])(
    'fails on missing %s before any remote call',
    async (name) => {
      const f = fixture();
      f.options.env[name] = '';
      const result = await buildPreflightReport(f.options);
      expect(result.ok).toBe(false);
      expect(result.line).toBe('preflight: required credential missing');
      expect(f.exec).not.toHaveBeenCalled();
      expect(f.fetch).not.toHaveBeenCalled();
    }
  );

  it('rejects an invalid tag or repository before any ref lookup', async () => {
    const f = fixture();
    f.options.env.RELEASE_TAG = 'main; rm -rf /';
    const result = await buildPreflightReport(f.options);
    expect(result.line).toBe('preflight: release context invalid');
    expect(f.git).not.toHaveBeenCalled();
    expect(f.exec).not.toHaveBeenCalled();
  });

  it('fails when the checkout is not the tag commit', async () => {
    const f = fixture();
    f.state.head = OTHER_SHA;
    const result = await buildPreflightReport(f.options);
    expect(result.line).toBe('preflight: refs: checkout identity mismatch');
    expect(f.exec).not.toHaveBeenCalled();
  });

  it('runs only read-only Supabase commands and every db push is a dry-run', async () => {
    const f = fixture();
    await buildPreflightReport(f.options);
    expect(f.trace).toEqual([
      '--version',
      `link --project-ref ${PROJECT}`,
      'migration list --remote',
      'db push --remote --skip-vault --dry-run'
    ]);
    const calls = f.exec.mock.calls.map(([, args]) => args);
    const pushes = calls.filter((args) => args.join(' ').includes('db push'));
    expect(pushes).toHaveLength(1);
    expect(
      pushes.every((args) => args.includes('--dry-run') && args.includes('--skip-vault'))
    ).toBe(true);
    expect(calls.map((args) => args.join(' ')).join('\n')).not.toMatch(
      /--include-|reset|repair|config push|db pull|--debug|migration up/
    );
  });

  it('never lets CLI output or secrets into the report on success', async () => {
    const f = fixture();
    const result = await buildPreflightReport(f.options);
    for (const secret of CANARIES) expect(result.markdown).not.toContain(secret);
    expect(result.markdown).not.toMatch(/postgres:|select 1|secret/i);
  });
});

describe('sanitizeReport', () => {
  it('keeps allowlisted fields and drops everything else', () => {
    const text = [
      'Verdict: FRESH',
      'Tag: v0.4.0',
      'Release SHA: ' + SHA,
      'Approved-pending: 20261101090000,20261102090000',
      'postgres://user:secret@host/db',
      'select * from players;',
      CANARIES[0],
      '- 20261101090000_first.sql: https://evil.example/x',
      '- ../../etc/passwd.sql: https://github.com/o/r/blob/' + SHA + '/supabase/migrations/x.sql',
      'Approved-pending: 20261101090000; drop table',
      'Reason: ' + 'x'.repeat(200),
      'Reason: link: ' + CANARIES[1],
      'Reason: history: CLI exit 17'
    ].join('\n');
    expect(sanitizeReport(text).split('\n')).toEqual([
      'Verdict: FRESH',
      'Tag: v0.4.0',
      'Release SHA: ' + SHA,
      'Approved-pending: 20261101090000,20261102090000',
      'Reason: history: CLI exit 17'
    ]);
  });
});

describe('preflight CLI entry', () => {
  function io() {
    return {
      out: { write: vi.fn<(text: string) => unknown>() },
      append: vi.fn<(f: string, t: string) => void>()
    };
  }

  it('writes the sanitized report to stdout and the job summary', async () => {
    const f = fixture();
    const sinks = io();
    await expect(main([], { ...f.options, ...sinks })).resolves.toBeUndefined();
    const written = sinks.out.write.mock.calls[0]![0];
    expect(written).toContain('Verdict: FRESH');
    expect(sinks.append).toHaveBeenCalledWith('/summary', written);
  });

  it.each([
    [1, `${NAMES[1]},${NAMES[2]}`, '20261102090000,20261103090000'],
    [3, 'none', 'none']
  ])('exposes job outputs and the record command (applied=%i)', async (applied, pending, value) => {
    const f = fixture(applied);
    f.options.env.GITHUB_OUTPUT = '/output';
    const sinks = io();
    await main([], { ...f.options, ...sinks });
    expect(sinks.append).toHaveBeenCalledWith(
      '/output',
      `status=fresh\npending=${pending}\nvalue=${value}\n`
    );
    expect(sinks.out.write.mock.calls[0]![0]).toContain(
      `\nscripts/record-approved-pending.sh v0.4.0 ${value}\n`
    );
    expect(sinks.out.write.mock.calls[0]![0]).toContain(
      '2. After reading the SQL, approve the waiting Record marker job'
    );
  });

  it('exposes an empty value for a suffixed tag through the CLI', async () => {
    const f = fixture();
    f.options.env.RELEASE_TAG = 'v0.4.0-rc.1';
    f.options.env.GITHUB_OUTPUT = '/output';
    const sinks = io();
    await main([], { ...f.options, ...sinks });
    expect(sinks.append).toHaveBeenCalledWith(
      '/output',
      `status=fresh\npending=${NAMES.slice(1).join(',')}\nvalue=\n`
    );
    expect(sinks.out.write.mock.calls[0]![0]).not.toContain('### Record command');
  });

  it.each([
    ['stale', (f: ReturnType<typeof fixture>) => (f.state.main = OTHER_SHA)],
    ['failed', (f: ReturnType<typeof fixture>) => (f.state.version = '3.6.0')]
  ])('exposes a %s status and no record command', async (status, arrange) => {
    const f = fixture();
    arrange(f);
    f.options.env.GITHUB_OUTPUT = '/output';
    const sinks = io();
    await expect(main([], { ...f.options, ...sinks })).rejects.toThrow('preflight:');
    expect(sinks.append).toHaveBeenCalledWith('/output', `status=${status}\npending=\nvalue=\n`);
    expect(sinks.out.write.mock.calls[0]![0]).not.toContain('record-approved-pending');
  });

  it('writes the report and then fails with a fixed line when not ok', async () => {
    const f = fixture();
    f.state.main = OTHER_SHA;
    const sinks = io();
    await expect(main([], { ...f.options, ...sinks })).rejects.toThrow(
      'preflight: refs: stale release: main advanced'
    );
    expect(sinks.out.write.mock.calls[0]![0]).toContain('Verdict: STALE');
    expect(sinks.append).toHaveBeenCalledTimes(1);
  });

  it('rejects arguments and an unwritable summary with fixed reasons', async () => {
    const f = fixture();
    const sinks = io();
    await expect(main(['extra'], { ...f.options, ...sinks })).rejects.toThrow(
      'preflight: unexpected arguments'
    );
    sinks.append.mockImplementation(() => {
      throw new Error(NOISE);
    });
    await expect(main([], { ...f.options, ...sinks })).rejects.toThrow(
      /^preflight: summary output inaccessible$/
    );
  });
});
