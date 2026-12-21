import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { approvedPending } from '../scripts/production-migrations.mjs';

const SCRIPT = 'scripts/record-approved-pending.sh';
const FIRST = '20261101090000';
const SECOND = '20261102090000';
const FILES = [{ version: FIRST }, { version: SECOND }];

// `gh` serves and stores the release body in a file; `git` only knows the two tag migrations.
// When CONCURRENT exists, it is appended to the body after the first read (a parallel writer).
const GH = `#!/usr/bin/env bash
echo "gh $*" >>"$DIR/calls"
case "$2" in
  view)
    cat "$DIR/body"
    if [ -f "$DIR/concurrent" ]; then cat "$DIR/concurrent" >>"$DIR/body"; rm "$DIR/concurrent"; fi ;;
  edit) cp "$5" "$DIR/body" ;;
  *) exit 99 ;;
esac
`;
const GIT = `#!/usr/bin/env bash
echo "git $*" >>"$DIR/calls"
case "$1" in
  fetch) exit 0 ;;
  ls-tree) printf 'supabase/migrations/%s\\n' ${FIRST}_first.sql ${SECOND}_second.sql ;;
  *) exit 99 ;;
esac
`;

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'record-marker-'));
  for (const [name, source] of [
    ['gh', GH],
    ['git', GIT]
  ] as const) {
    writeFileSync(path.join(dir, name), source);
    chmodSync(path.join(dir, name), 0o755);
  }
  writeFileSync(path.join(dir, 'body'), 'changelog\n');
  writeFileSync(path.join(dir, 'calls'), '');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const read = (name: string) => readFileSync(path.join(dir, name), 'utf8');
const markers = () => read('body').match(/^Approved-pending:.*$/gm) ?? [];
function run(args: string[], input = 'y\n') {
  return spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    input,
    env: { PATH: dir + path.delimiter + process.env.PATH, DIR: dir }
  });
}

describe('record-approved-pending.sh', () => {
  it.each([
    ['none', []],
    [FIRST, [FIRST]],
    [`${FIRST}, ${SECOND}`, [FIRST, SECOND]]
  ])('records %j as one marker the deploy parser accepts', (value, expected) => {
    const result = run(['v1.2.3', value]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Recorded.');
    expect(markers()).toHaveLength(1);
    expect(approvedPending(read('body'), FILES)).toEqual(expected);
    expect(read('body').startsWith('changelog\n')).toBe(true);
  });

  it.each(['n\n', '\n', ''])('changes nothing when the answer is %j', (answer) => {
    const result = run(['v1.2.3', 'none'], answer);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('aborted, nothing changed');
    expect(read('body')).toBe('changelog\n');
    expect(read('calls')).not.toContain('release edit');
  });

  it('replaces an existing marker in a CRLF body instead of adding a second one', () => {
    writeFileSync(path.join(dir, 'body'), 'changelog\r\n\r\nApproved-pending: none\r\nfooter\r\n');
    const result = run(['v1.2.3', FIRST]);
    expect(result.status).toBe(0);
    expect(markers()).toEqual([`Approved-pending: ${FIRST}`]);
    expect(read('body')).toContain('changelog\r\n');
    expect(read('body')).toContain('footer\r\n');
  });

  it('keeps text another writer added while the confirmation prompt was open', () => {
    writeFileSync(path.join(dir, 'concurrent'), 'preflight result block\n');
    const result = run(['v1.2.3', 'none']);
    expect(result.status).toBe(0);
    expect(read('body')).toContain('preflight result block');
    expect(markers()).toEqual(['Approved-pending: none']);
  });

  it.each([
    [['1.2.3', 'none'], 'tag must look like'],
    [['v1.2.3; true', 'none'], 'tag must look like'],
    [['v1.2.3', 'all'], "value must be 'none' or 14-digit versions"],
    [['v1.2.3', '2026'], "value must be 'none' or 14-digit versions"],
    [['v1.2.3', `${FIRST},${FIRST}`], 'duplicate version'],
    [['v1.2.3', '20261199090000'], 'version 20261199090000 is not in v1.2.3'],
    [['v1.2.3'], 'usage:']
  ])('rejects %j without touching the release', (args, message) => {
    const result = run(args);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    expect(read('calls')).not.toContain('gh ');
  });
});
