import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync('.github/workflows/release-preflight.yml', 'utf8');
const release = readFileSync('.github/workflows/release.yml', 'utf8');
const script = readFileSync('scripts/production-release-preflight.mjs', 'utf8');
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
const jobs = (text: string) =>
  text
    .split(/^jobs:\n/m)[1]!
    .split(/^(?= {2}[\w-]+:$)/m)
    .filter(Boolean);
const findJob = (name: string) => jobs(yaml).find((job) => job.startsWith(`  ${name}:\n`))!;
const preflightJob = findJob('preflight');
const publishJob = findJob('publish');
const recordJob = findJob('record');

describe('release preflight workflow safety contract', () => {
  it('triggers only on published releases and manual dispatch, never PR or untrusted events', () => {
    expect(yaml).toMatch(/^on:\n {2}release:\n {4}types: \[published\]\n {2}workflow_dispatch:/m);
    expect(yaml).not.toMatch(/pull_request|workflow_run|issue_comment|\bpush:|schedule:/);
    const condition = yaml.split('\n').find((line) => line.startsWith('    if:'))!;
    expect(condition).toContain("startsWith(github.event.release.tag_name, 'v')");
    expect(condition).toContain("github.ref == 'refs/heads/main'");
  });

  it('keeps the secret-holding job read-only and separates the marker gate from production', () => {
    expect(yaml).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(yaml).not.toMatch(/pull-requests|deployments|id-token/);
    expect(yaml).not.toContain('environment: production');
    expect(yaml.match(/^ {4}environment:/gm)).toHaveLength(2);
    expect(preflightJob).toContain('    environment: release-preflight\n');
    expect(preflightJob).not.toMatch(/: write|GITHUB_TOKEN|github\.token/);
    expect(recordJob).toContain('    environment: release-marker\n');
    expect(yaml).toContain(
      'concurrency:\n  group: release-body-${{ github.event.release.tag_name || inputs.tag }}\n  cancel-in-progress: false\n'
    );
    expect(yaml).not.toMatch(/gh release|gh api/);
    expect(yaml).not.toMatch(/\bsecrets\.(?:SUPABASE_|CLOUDFLARE_|RELEASE_PLEASE)/);
    expect(yaml).not.toMatch(/wrangler|cf deploy|pnpm build|continue-on-error/);
  });

  it('writes the result from a secretless job that runs only trusted code from main', () => {
    expect(publishJob).toContain('    needs: preflight\n');
    expect(publishJob).toContain(
      "    if: always() && needs.preflight.result != 'skipped' && needs.preflight.result != 'cancelled'\n"
    );
    expect(publishJob).toContain('    permissions:\n      contents: write\n');
    expect(publishJob).not.toMatch(/secrets\.|environment:|pnpm|npm |setup-node|refs\/tags/);
    expect(publishJob).toContain('ref: refs/heads/main');
    expect(publishJob).toContain('persist-credentials: false');
    expect(publishJob.match(/run: .*/g)).toEqual([
      'run: node scripts/production-release-result.mjs'
    ]);
    expect(publishJob).toContain('GITHUB_TOKEN: ${{ github.token }}');
    expect(publishJob).toContain('PREFLIGHT_RESULT: ${{ needs.preflight.result }}');
    expect(publishJob).toContain('PREFLIGHT_STATUS: ${{ needs.preflight.outputs.status }}');
    expect(publishJob).toContain('PREFLIGHT_PENDING: ${{ needs.preflight.outputs.pending }}');
    expect(preflightJob).toContain(
      'status: ${{ steps.main_tip.outputs.status || steps.report.outputs.status }}'
    );
    expect(preflightJob).toContain('pending: ${{ steps.report.outputs.pending }}');
    expect(preflightJob).toContain('value: ${{ steps.report.outputs.value }}');
  });

  it('waits for human approval on release-marker before recording the preflight value from main', () => {
    expect(recordJob).toContain('    needs: [preflight, publish]\n');
    for (const predicate of [
      "needs.preflight.result == 'success'",
      "needs.preflight.outputs.status == 'fresh'",
      "needs.preflight.outputs.value != ''",
      "needs.publish.result == 'success'"
    ])
      expect(recordJob).toContain(predicate);
    expect(recordJob).toContain('    environment: release-marker\n');
    expect(recordJob).toContain('    permissions:\n      contents: write\n');
    expect(recordJob).not.toMatch(/secrets\.|pnpm|npm |setup-node|refs\/tags/);
    expect(recordJob).toContain('ref: refs/heads/main');
    expect(recordJob).toContain('persist-credentials: false');
    expect(recordJob.match(/run: .*/g)).toEqual([
      `run: printf 'y\\n' | bash scripts/record-approved-pending.sh "$RELEASE_TAG" "$APPROVED_PENDING"`
    ]);
    expect(recordJob).toContain('RELEASE_TAG: ${{ github.event.release.tag_name || inputs.tag }}');
    expect(recordJob).toContain('APPROVED_PENDING: ${{ needs.preflight.outputs.value }}');
    expect(recordJob).toContain('GH_TOKEN: ${{ github.token }}');
    expect(recordJob).toContain('GH_REPO: ${{ github.repository }}');
    expect(yaml.indexOf('  record:\n')).toBeGreaterThan(
      yaml.indexOf('node scripts/production-release-result.mjs')
    );
  });

  it('never gives one job both Supabase secrets and write permission', () => {
    for (const text of [yaml, executable(release)]) {
      const workflowWrite = /^permissions:\n(?: {2}.*\n)*? {2}[\w-]+: write$/m.test(text);
      for (const job of jobs(text)) {
        const own = /^ {4}permissions:\n((?: {6}.*\n)+)/m.exec(job)?.[1];
        const writes = own ? own.includes(': write') : workflowWrite;
        expect(writes && /secrets\.\w*SUPABASE/.test(job)).toBe(false);
      }
    }
  });

  it('validates the tag shape from an env var in a shell step before checkout', () => {
    const step = yaml
      .split(/^ {6}- /m)
      .find((text) => text.includes('Validate release tag shape'))!;
    expect(step).toContain('"$RELEASE_TAG"');
    expect(step).toContain(String.raw`^v[0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.+-]+)?$`);
    for (const line of step.split('\n').filter((text) => text.trimStart().startsWith('printf')))
      expect(line).not.toContain('${{');
    expect(yaml.indexOf('Validate release tag shape')).toBeLessThan(
      yaml.indexOf('actions/checkout@')
    );
  });

  describe('stale candidate gate before any tag code runs', () => {
    const name = 'Require the tag commit to be the current main tip';
    const step = () => yaml.split(/^ {6}- /m).find((text) => text.includes(name)) ?? '';
    const HEAD = 'a'.repeat(40);

    // Runs the step's real shell (GitHub's `bash -e`) against a stubbed git function.
    function runStep(head: string, lsRemote: string) {
      const source = step()
        .split('run: |\n')[1]!
        .replace(/^ {10}/gm, '');
      const dir = mkdtempSync(path.join(tmpdir(), 'preflight-stale-'));
      try {
        const summary = path.join(dir, 'summary');
        writeFileSync(summary, '');
        const stub = `git() { case "$1" in rev-parse) ${head} ;; ls-remote) ${lsRemote} ;; *) return 99 ;; esac; }\n`;
        const result = spawnSync('bash', ['-e', '-c', stub + source], {
          encoding: 'utf8',
          env: {
            PATH: process.env.PATH,
            RELEASE_TAG: 'v1.2.3',
            GITHUB_STEP_SUMMARY: summary,
            GITHUB_OUTPUT: path.join(dir, 'output')
          }
        });
        const output = path.join(dir, 'output');
        return {
          status: result.status,
          stdout: result.stdout,
          summary: readFileSync(summary, 'utf8'),
          output: existsSync(output) ? readFileSync(output, 'utf8') : ''
        };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    const tip = (sha: string) => `printf '%s\\trefs/heads/main\\n' ${sha}`;

    it('is a secretless step after checkout and before setup, install and the report', () => {
      expect(step()).not.toMatch(/secrets\.|\$\{\{/);
      const order = [
        'actions/checkout@',
        name,
        'pnpm/action-setup@',
        'actions/setup-node@',
        'pnpm install',
        'secrets.'
      ].map((text) => yaml.indexOf(text));
      expect(order.every((index, position) => index > (order[position - 1] ?? -1))).toBe(true);
    });

    it('passes silently when HEAD is the main tip', () => {
      expect(runStep(`echo ${HEAD}`, tip(HEAD))).toEqual({
        status: 0,
        stdout: '',
        summary: '',
        output: ''
      });
    });

    it('fails with an explicit STALE verdict when main moved', () => {
      const result = runStep(`echo ${HEAD}`, tip('b'.repeat(40)));
      expect(result.status).toBe(1);
      expect(result.summary).toContain('Verdict: STALE\nTag: v1.2.3\n');
      expect(result.stdout).toBe(result.summary);
      expect(result.output).toBe('status=stale\n');
    });

    it.each([
      ['main lookup fails', `echo ${HEAD}`, 'return 2'],
      ['main lookup is empty', `echo ${HEAD}`, 'true'],
      ['HEAD lookup fails', 'return 2', tip(HEAD)],
      ['both are empty', 'true', 'true']
    ])('fails closed when the %s', (_case, head, lsRemote) => {
      const result = runStep(head, lsRemote);
      expect(result.status).toBe(1);
      expect(result.summary).toContain('Verdict: FAILED\nTag: v1.2.3\n');
      expect(result.summary).toContain('preflight: refs: ref lookup failed');
    });
  });

  describe('every failing step leaves one fixed verdict in the job summary', () => {
    const stepWith = (text: string) =>
      preflightJob.split(/^ {6}- /m).find((step) => step.includes(text)) ?? '';
    const failureStep = () => stepWith('Report setup failure');
    const reportStep = () => stepWith('Generate preflight report');

    // Runs a step's real `run: |` block with GitHub's `bash -e` and returns what it wrote.
    function run(step: string, env: Record<string, string>, stub = '') {
      const block = /run: \|\n((?: {10}.*\n|\n)+)/.exec(`${step}\n`)?.[1];
      if (!block) throw new Error('run block not found');
      const dir = mkdtempSync(path.join(tmpdir(), 'preflight-failure-'));
      try {
        const summary = path.join(dir, 'summary');
        writeFileSync(summary, '');
        const result = spawnSync('bash', ['-e', '-c', stub + block.replace(/^ {10}/gm, '')], {
          encoding: 'utf8',
          env: { PATH: process.env.PATH, GITHUB_STEP_SUMMARY: summary, ...env }
        });
        return {
          status: result.status,
          stdout: result.stdout,
          summary: readFileSync(summary, 'utf8')
        };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    const outcomes = (tag: string, cli: string) => ({
      RELEASE_TAG: 'v1.2.3',
      TAG_OUTCOME: tag,
      CLI_OUTCOME: cli
    });

    it('runs last, only for failures the stale gate and report step did not already report', () => {
      expect(failureStep()).toContain(
        "if: failure() && steps.main_tip.outcome != 'failure' && steps.report.outcome != 'failure'"
      );
      expect(failureStep()).toContain('TAG_OUTCOME: ${{ steps.tag.outcome }}');
      expect(failureStep()).toContain('CLI_OUTCOME: ${{ steps.cli.outcome }}');
      expect(failureStep().split('run: |')[1]!.split('env:')[0]).not.toContain('${{');
      expect(preflightJob.split(/^ {6}- /m).at(-1)).toBe(failureStep());
      for (const id of ['tag', 'main_tip', 'cli', 'report'])
        expect(yaml).toMatch(new RegExp(`^ {8}id: ${id}$`, 'm'));
    });

    it.each([
      ['an invalid tag, without echoing it', 'failure', 'skipped', 'invalid release tag', false],
      ['a failure before validation', '', '', 'setup failed', false],
      ['a wrong CLI version', 'success', 'failure', 'CLI version mismatch', true],
      ['an install or setup failure', 'success', 'skipped', 'setup failed', true]
    ])('reports %s', (_case, tag, cli, reason, echoesTag) => {
      const result = run(failureStep(), outcomes(tag, cli));
      expect(result.summary).toBe(
        [
          '## Production release preflight failed',
          '',
          'Verdict: FAILED',
          ...(echoesTag ? ['Tag: v1.2.3'] : []),
          `preflight: ${reason}`,
          ''
        ].join('\n')
      );
      expect(result.stdout).toBe(result.summary);
    });

    it.each(['main; rm -rf /', 'v1.2.3\n## injected', '## injected\nv1.2.3', 'v1.2'])(
      'rejects the tag %j as a whole string',
      (tag) => {
        expect(run(stepWith('Validate release tag shape'), { RELEASE_TAG: tag }).status).toBe(1);
      }
    );

    it('accepts a well-formed tag', () => {
      const result = run(stepWith('Validate release tag shape'), { RELEASE_TAG: 'v1.2.3-rc.1' });
      expect(result.status).toBe(0);
    });

    it.each([
      ['adds a verdict when the script dies without one', 'return 1', 1, ['Verdict: FAILED']],
      [
        'keeps only the script verdict when it wrote one',
        'echo "Verdict: STALE" >>"$GITHUB_STEP_SUMMARY"; return 1',
        1,
        ['Verdict: STALE']
      ],
      ['adds nothing on success', 'return 0', 0, []]
    ])('report step %s', (_case, body, status, verdicts) => {
      const result = run(reportStep(), { RELEASE_TAG: 'v1.2.3' }, `node() { ${body}; }\n`);
      expect(result.status).toBe(status);
      expect(result.summary.match(/^Verdict: .*$/gm) ?? []).toEqual(verdicts);
    });
  });

  describe('record job runs the marker script after approval', () => {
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

    function runRecord(tag: string, value: string) {
      const dir = mkdtempSync(path.join(tmpdir(), 'record-marker-'));
      try {
        for (const [name, source] of [
          ['gh', GH],
          ['git', GIT]
        ] as const) {
          writeFileSync(path.join(dir, name), source);
          chmodSync(path.join(dir, name), 0o755);
        }
        writeFileSync(path.join(dir, 'body'), 'changelog\n');
        writeFileSync(path.join(dir, 'calls'), '');
        const step = yaml
          .split(/^ {6}- /m)
          .find((text) => text.includes('scripts/record-approved-pending.sh'))!;
        const command = step
          .split('\n')
          .map((line) => line.trim())
          .find((line) => line.startsWith('run: '))!
          .slice('run: '.length);
        const result = spawnSync('bash', ['-e', '-c', command], {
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
        return {
          status: result.status,
          body: readFileSync(path.join(dir, 'body'), 'utf8'),
          calls: readFileSync(path.join(dir, 'calls'), 'utf8')
        };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }

    it('records the preflight value non-interactively with the script', () => {
      const recorded = runRecord('v1.2.3', FIRST);
      expect(recorded.status).toBe(0);
      expect(recorded.body).toContain(`Approved-pending: ${FIRST}\n`);
      expect(recorded.body.match(/^Approved-pending:/gm)).toHaveLength(1);
      expect(recorded.body).toContain('changelog\n');
      expect(recorded.calls).toContain(
        'git fetch --quiet origin refs/tags/v1.2.3:refs/tags/v1.2.3'
      );
      expect(recorded.calls).toContain('gh release edit v1.2.3 --notes-file');
    });

    it('rejects a tampered value without touching the release', () => {
      const rejected = runRecord('v1.2.3', `smuggled; ${FIRST}`);
      expect(rejected.status).toBe(1);
      expect(rejected.body).toBe('changelog\n');
      expect(rejected.calls).toBe('');
    });
  });

  // The "no non-dry-run db push" proof is the exec-allowlist test in
  // test/production-release-preflight.test.ts ("runs only read-only Supabase commands and every
  // db push is a dry-run"); this file only checks the workflow text has no mutating command.
  it('checks out the exact tag without persisted credentials and pins the same actions as release.yml', () => {
    expect(yaml).toContain('ref: refs/tags/${{ env.RELEASE_TAG }}');
    expect(yaml).toContain('persist-credentials: false');
    expect(pins(workflow).length).toBeGreaterThanOrEqual(3);
    for (const pin of pins(workflow)) expect(pins(release)).toContain(pin);
    expect(yaml).toContain('version: 12.13.0');
    expect(yaml).toContain("node-version: '26'");
    const order = [
      'refs/tags/',
      'pnpm install --frozen-lockfile',
      'test "$(pnpm exec supabase --version)" = \'3.7.0\'',
      'node scripts/production-release-preflight.mjs'
    ].map((text) => yaml.indexOf(text));
    expect(order.every((index, position) => index > (order[position - 1] ?? -1))).toBe(true);
  });

  it('exposes only the dedicated preflight secrets, to the single report step', () => {
    const secrets = [...yaml.matchAll(/secrets\.([A-Z_]+)/g)].map((match) => match[1]);
    expect(secrets.toSorted((a, b) => a!.localeCompare(b!))).toEqual([
      'PREFLIGHT_SUPABASE_ACCESS_TOKEN',
      'PREFLIGHT_SUPABASE_DB_PASSWORD'
    ]);
    const step = yaml.split(/^ {6}- /m).filter((text) => text.includes('secrets.'));
    expect(step).toHaveLength(1);
    expect(step[0]).toContain('node scripts/production-release-preflight.mjs');
    expect(step[0]).toContain(
      'SUPABASE_ACCESS_TOKEN: ${{ secrets.PREFLIGHT_SUPABASE_ACCESS_TOKEN }}'
    );
    expect(step[0]).toContain(
      'SUPABASE_DB_PASSWORD: ${{ secrets.PREFLIGHT_SUPABASE_DB_PASSWORD }}'
    );
    for (const line of yaml.split('\n').filter((text) => text.trimStart().startsWith('run:')))
      expect(line).not.toContain('${{');
    expect(yaml).not.toContain('GITHUB_ENV');
  });

  it('contains no mutating Supabase command; only version, link, list and dry-run exist', () => {
    const commands = [
      ...(yaml + '\n' + executable(script)).matchAll(/supabase\s+([a-z-]+(?:\s+[a-z-]+)?)/g)
    ];
    expect(commands.map((match) => match[1])).toEqual(['--version']);
    for (const text of [yaml, executable(script)])
      expect(text).not.toMatch(
        /--include-|db reset|migration repair|config push|db pull|migration up|db push(?! --remote --dry-run --skip-vault)/
      );
    expect(script).not.toMatch(/db push|migration list|supabase link/);
  });

  it('leaves the deploy workflow untouched in its gate', () => {
    expect(release.match(/environment: production/g)).toHaveLength(1);
    expect(release).not.toContain('release-preflight');
  });
});
