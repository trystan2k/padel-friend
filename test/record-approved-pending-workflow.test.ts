import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const workflow = readFileSync('.github/workflows/record-approved-pending.yml', 'utf8');
const preflight = readFileSync('.github/workflows/release-preflight.yml', 'utf8');
const release = readFileSync('.github/workflows/release.yml', 'utf8');
const executable = (text: string) =>
  text
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');
const yaml = executable(workflow);
const pins = (text: string) =>
  [...text.matchAll(/uses: ([\w./-]+@[0-9a-f]{40}) # (v[\w.]+)/g)].map(
    (match) => `${match[1]!}${match[2]!}`
  );
const FIRST = '20261101090000';
const SECOND = '20261102090000';

const GH = `#!/usr/bin/env bash
echo "gh $*" >>"$DIR/calls"
case "$2" in
  view) cat "$DIR/body" ;;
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
  dir = mkdtempSync(path.join(tmpdir(), 'record-marker-workflow-'));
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

function runStep(tag: string, value: string) {
  const step = yaml
    .split(/^ {6}- /m)
    .find((text) => text.includes('scripts/record-approved-pending.sh'))!;
  const command = step
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith('run: '))!
    .slice('run: '.length);
  return spawnSync('bash', ['-e', '-c', command], {
    encoding: 'utf8',
    env: {
      PATH: dir + path.delimiter + process.env.PATH,
      DIR: dir,
      RELEASE_TAG: tag,
      APPROVED_PENDING: value,
      GH_TOKEN: 'test-token',
      GH_REPO: 'acme/app'
    }
  });
}

describe('record approved pending workflow safety contract', () => {
  it('triggers only on manual dispatch with tag and value inputs', () => {
    expect(yaml).toMatch(
      /^on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}tag:\n {8}description: .+\n {8}required: true\n {8}type: string\n {6}value:\n {8}description: .+\n {8}required: true\n {8}type: string$/m
    );
    expect(yaml).not.toMatch(/pull_request|workflow_run|issue_comment|\bpush:|schedule:|release:/);
    expect(yaml).toContain(
      "if: github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'"
    );
  });

  it('keeps write access with the job token only and has no environment, secrets or deploy step', () => {
    expect(yaml).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(yaml).toContain('    permissions:\n      contents: write\n');
    expect(yaml).not.toMatch(
      /pull-requests|deployments|id-token|environment:|secrets\.|continue-on-error|SUPABASE|CLOUDFLARE|wrangler|pnpm |setup-node/
    );
    expect(yaml).toContain('GH_TOKEN: ${{ github.token }}');
    expect(yaml).toContain('GH_REPO: ${{ github.repository }}');
    expect(yaml.match(/^ {4}permissions:/gm)).toHaveLength(1);
  });

  it('checks out main without persisted credentials with the pinned checkout action', () => {
    expect(yaml).toContain('ref: refs/heads/main');
    expect(yaml).toContain('persist-credentials: false');
    expect(pins(workflow)).toHaveLength(1);
    for (const pin of pins(workflow)) expect(pins(release)).toContain(pin);
  });

  it('passes inputs to the script through quoted env vars, never shell interpolation', () => {
    expect(yaml).toContain('RELEASE_TAG: ${{ inputs.tag }}');
    expect(yaml).toContain('APPROVED_PENDING: ${{ inputs.value }}');
    expect(yaml).toContain(
      `run: printf 'y\\n' | bash scripts/record-approved-pending.sh "$RELEASE_TAG" "$APPROVED_PENDING"`
    );
    for (const line of yaml.split('\n').filter((text) => text.trimStart().startsWith('run:')))
      expect(line).not.toContain('${{');
  });

  it('shares the release-body lock with the preflight workflow', () => {
    expect(yaml).toContain('group: release-body-${{ inputs.tag }}');
    expect(preflight).toContain(
      'group: release-body-${{ github.event.release.tag_name || inputs.tag }}'
    );
    for (const text of [yaml, executable(preflight)])
      expect(text).toContain('cancel-in-progress: false');
  });

  it('runs the script non-interactively with the dispatched tag and value', () => {
    expect(runStep('v1.2.3', FIRST).status).toBe(0);
    expect(read('body')).toContain(`Approved-pending: ${FIRST}\n`);
    expect(read('body').match(/^Approved-pending:/gm)).toHaveLength(1);
    expect(read('body')).toContain('changelog\n');
    expect(read('calls')).toContain('git fetch --quiet origin refs/tags/v1.2.3:refs/tags/v1.2.3');
    expect(read('calls')).toContain('gh release edit v1.2.3 --notes-file');

    const result = runStep('v1.2.3', `smuggled; ${FIRST}`);
    expect(result.status).toBe(1);
    expect(read('body').match(/^Approved-pending:/gm)).toHaveLength(1);
  });
});
