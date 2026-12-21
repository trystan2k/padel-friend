import { describe, expect, it, vi } from 'vitest';
import { approvedPending } from '../scripts/production-migrations.mjs';
import { buildNoticeBody } from '../scripts/production-release-notice.mjs';
import {
  buildResultBlock,
  buildResultBody,
  publishResult,
  type ResultOptions
} from '../scripts/production-release-result.mjs';

const TAG = 'v1.2.3';
const FILE_A = '20261101090000_first.sql';
const FILE_B = '20261102090000_second.sql';
const START = '<!-- release-preflight-result:start -->';
const END = '<!-- release-preflight-result:end -->';
const COMMAND = 'scripts/record-approved-pending.sh';
const base = { tag: TAG, repository: 'acme/app', runId: '77', result: 'success' };

const fresh = (pending: string) => buildResultBlock({ ...base, status: 'fresh', pending });
const count = (text: string, part: string) => text.split(part).length - 1;
const markerLines = (text: string) => text.match(/^Approved-pending:.*$/gm) ?? [];

describe('preflight result block', () => {
  it('states a no-op release with the exact record command', () => {
    const block = fresh('none');
    expect(block).toContain('No pending migrations');
    expect(block).toContain(`\n${COMMAND} ${TAG} none\n`);
    expect(block).toContain(
      `Or dispatch the **Record approved pending** workflow from \`main\` with \`tag\` \`${TAG}\` and \`value\` \`none\`.`
    );
    expect(block).toContain('https://github.com/acme/app/actions/runs/77');
  });

  it('lists pending migrations with SQL links, view commands and the record command', () => {
    const block = fresh(`${FILE_B},${FILE_A}`);
    expect(block).toContain('Migrations to review: 2');
    for (const file of [FILE_A, FILE_B]) {
      expect(block).toContain(
        `https://github.com/acme/app/blob/${TAG}/supabase/migrations/${file}`
      );
      expect(block).toContain(`\ngit show ${TAG}:supabase/migrations/${file}\n`);
    }
    expect(block).toContain(`\n${COMMAND} ${TAG} 20261101090000,20261102090000\n`);
    expect(block).toContain(
      `Or dispatch the **Record approved pending** workflow from \`main\` with \`tag\` \`${TAG}\` and \`value\` \`20261101090000,20261102090000\`.`
    );
    expect(block).toContain('production-release-runbook.md');
  });

  it.each([
    ['stale', { status: 'stale', pending: '', result: 'failure' }, 'Stale'],
    ['failed', { status: 'failed', pending: '', result: 'failure' }, 'Failed'],
    ['missing status', { status: '', pending: '', result: 'failure' }, 'Failed'],
    ['unknown status', { status: 'green', pending: 'none' }, 'Failed'],
    ['fresh from a failed job', { status: 'fresh', pending: 'none', result: 'failure' }, 'Failed'],
    ['fresh without pending', { status: 'fresh', pending: '' }, 'Failed'],
    ['fresh with a bad file name', { status: 'fresh', pending: '../x.sql' }, 'Failed'],
    ['fresh with injected text', { status: 'fresh', pending: `${FILE_A}\nrm -rf` }, 'Failed'],
    ['fresh with duplicates', { status: 'fresh', pending: `${FILE_A},${FILE_A}` }, 'Failed']
  ])('gives no record command when %s', (_case, input, verdict) => {
    const block = buildResultBlock({ ...base, ...input });
    expect(block).toContain(verdict);
    expect(block).toContain('Do not record a marker or approve');
    expect(block).not.toContain(COMMAND);
    expect(block).not.toContain('rm -rf');
    expect(block).toContain('https://github.com/acme/app/actions/runs/77');
  });

  it('never starts a line with the deploy marker', () => {
    for (const block of [fresh('none'), fresh(FILE_A)]) expect(markerLines(block)).toEqual([]);
  });

  it.each(['v1.2.3-rc.1', 'v1.2.3+build.5', 'v1.2.3-rc.1+build'])(
    'writes a block without a record command for the suffixed tag %s',
    (tag) => {
      const block = buildResultBlock({ ...base, tag, status: 'fresh', pending: FILE_A });
      expect(block).toContain(`/blob/${tag}/supabase/migrations/${FILE_A}`);
      expect(block).toContain(`\ngit show ${tag}:supabase/migrations/${FILE_A}\n`);
      expect(block).toContain('by hand');
      expect(block).toContain('`Approved-pending: 20261101090000`');
      expect(block).not.toContain(COMMAND);
      expect(markerLines(block)).toEqual([]);
    }
  );

  it.each([
    { tag: 'v1.2' },
    { tag: 'v1.2.3-$(id)' },
    { tag: 'v1.2.3-a b' },
    { tag: 'v1.2.3-`x`' },
    { tag: 'v1.2.3-a)/..' },
    { tag: 'v1.2.3\nrm' },
    { tag: 'v1.2.3-rc\n' },
    { tag: 'v1.2.3-' + 'a'.repeat(128) },
    { repository: 'acme' },
    { runId: 'x' }
  ])('rejects invalid context %j', (override) => {
    expect(() =>
      buildResultBlock({ ...base, status: 'fresh', pending: 'none', ...override })
    ).toThrow('release result: context invalid');
  });
});

describe('preflight result body transform', () => {
  const noticed = buildNoticeBody('## changelog\n\n* thing\n', TAG).body;

  it('appends once and is idempotent', () => {
    const first = buildResultBody(noticed, fresh('none'));
    expect(first.changed).toBe(true);
    expect(first.body.startsWith(noticed)).toBe(true);
    expect(buildResultBody(first.body, fresh('none'))).toEqual({
      body: first.body,
      changed: false
    });
  });

  it('replaces only its own block and keeps the human marker valid for the deploy parser', () => {
    const marked =
      buildResultBody(noticed, fresh(FILE_A)).body + '\nApproved-pending: 20261101090000\n';
    const next = buildResultBody(marked, fresh('none')).body;
    expect(count(next, START)).toBe(1);
    expect(count(next, END)).toBe(1);
    expect(next).not.toContain(FILE_A);
    expect(next.startsWith(noticed)).toBe(true);
    expect(next.endsWith('\nApproved-pending: 20261101090000\n')).toBe(true);
    expect(approvedPending(next, [{ version: '20261101090000' }])).toEqual(['20261101090000']);
    expect(buildNoticeBody(next, TAG).changed).toBe(false);
  });

  it('handles CRLF bodies and a marker a human put inside the block', () => {
    const edited = buildResultBody('log\n', fresh(FILE_A))
      .body.replace(END, 'Approved-pending: 20261101090000\n' + END)
      .replaceAll('\n', '\r\n');
    const next = buildResultBody(edited, fresh('none')).body;
    expect(count(next, START)).toBe(1);
    expect(next.startsWith('log\r\n')).toBe(true);
    expect(approvedPending(next, [{ version: '20261101090000' }])).toEqual(['20261101090000']);
  });

  it('never swallows text after a start line that lost its end line', () => {
    const broken = `log\n${START}\nApproved-pending: none\nkeep me\n`;
    const once = buildResultBody(broken, fresh('none')).body;
    const twice = buildResultBody(once, fresh(FILE_A)).body;
    expect(twice).toContain('keep me');
    expect(markerLines(twice)).toEqual(['Approved-pending: none']);
    expect(count(twice, END)).toBe(1);
  });
});

describe('publishResult', () => {
  const env = {
    RELEASE_TAG: TAG,
    GITHUB_REPOSITORY: 'acme/app',
    GITHUB_TOKEN: 'secret-token',
    GITHUB_RUN_ID: '77',
    GITHUB_EVENT_NAME: 'release',
    PREFLIGHT_RESULT: 'success',
    PREFLIGHT_STATUS: 'fresh',
    PREFLIGHT_PENDING: 'none'
  };

  function release(initial: string) {
    const state = { body: initial, patches: 0, drop: 0 };
    const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const fetch = vi.fn<ResultOptions['fetch']>(async (_url, options) => {
      if (options?.method === 'PATCH') {
        state.patches += 1;
        if (state.drop > 0) state.drop -= 1;
        else {
          const patch: { body: string } = JSON.parse(String(options.body));
          state.body = patch.body;
        }
      }
      return { ok: true, status: 200, json: async () => ({ id: 42, body: state.body }) };
    });
    const out = { write: vi.fn<(text: string) => void>() };
    return { state, sleep, fetch, out };
  }

  it('writes the block into the release body without exposing the token', async () => {
    const f = release(buildNoticeBody('log\n', TAG).body);
    await publishResult({ env, ...f });
    expect(f.state.body).toContain(`${COMMAND} ${TAG} none`);
    expect(f.fetch.mock.calls[0]![0]).toBe(
      'https://api.github.com/repos/acme/app/releases/tags/v1.2.3'
    );
    expect(f.sleep).not.toHaveBeenCalled();
    expect(f.state.body + JSON.stringify(f.out.write.mock.calls)).not.toContain('secret-token');
  });

  it('publishes a suffixed tag through an encoded API path', async () => {
    const f = release(buildNoticeBody('log\n', TAG).body);
    await publishResult({ env: { ...env, RELEASE_TAG: 'v1.2.3+build' }, ...f });
    expect(f.fetch.mock.calls[0]![0]).toBe(
      'https://api.github.com/repos/acme/app/releases/tags/v1.2.3%2Bbuild'
    );
    expect(f.state.body).toContain(START);
  });

  it('does not patch when the block is already current', async () => {
    const f = release(buildNoticeBody('log\n', TAG).body);
    await publishResult({ env, ...f });
    await publishResult({ env, ...f });
    expect(f.state.patches).toBe(1);
  });

  it('waits for the release notice so the two writers cannot overwrite each other', async () => {
    const f = release('log\n');
    f.sleep.mockImplementationOnce(async () => {
      f.state.body = buildNoticeBody(f.state.body, TAG).body;
    });
    await publishResult({ env, ...f });
    expect(f.sleep).toHaveBeenCalledTimes(1);
    expect(f.state.body).toContain('release-preflight-notice');
    expect(f.state.body).toContain(START);
  });

  it('writes anyway after a bounded wait when the notice never appears', async () => {
    const f = release('log\n');
    await publishResult({ env, ...f });
    expect(f.sleep.mock.calls.length).toBeGreaterThan(0);
    expect(f.sleep.mock.calls.length).toBeLessThanOrEqual(30);
    expect(f.state.body).toContain(START);
  });

  it('does not wait on a manual dispatch', async () => {
    const f = release('log\n');
    await publishResult({ env: { ...env, GITHUB_EVENT_NAME: 'workflow_dispatch' }, ...f });
    expect(f.sleep).not.toHaveBeenCalled();
  });

  it('retries when the block is missing after the write, then fails', async () => {
    const f = release(buildNoticeBody('log\n', TAG).body);
    f.state.drop = 1;
    await publishResult({ env, ...f });
    expect(f.state.patches).toBe(2);
    expect(f.state.body).toContain(START);

    const lost = release(buildNoticeBody('log\n', TAG).body);
    lost.state.drop = 10;
    await expect(publishResult({ env, ...lost })).rejects.toThrow('body update did not persist');
    expect(lost.state.patches).toBe(3);
  });

  it('fails closed without a token or on API errors', async () => {
    const f = release('log\n');
    await expect(publishResult({ env: { ...env, GITHUB_TOKEN: '' }, ...f })).rejects.toThrow(
      'GITHUB_TOKEN missing'
    );
    expect(f.fetch).not.toHaveBeenCalled();
    f.fetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
    await expect(publishResult({ env, ...f })).rejects.toThrow('release lookup failed (404)');
  });
});
