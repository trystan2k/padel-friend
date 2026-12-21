import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

describe('release preflight workflow safety contract', () => {
  it('triggers only on published releases and manual dispatch, never PR or untrusted events', () => {
    expect(yaml).toMatch(/^on:\n {2}release:\n {4}types: \[published\]\n {2}workflow_dispatch:/m);
    expect(yaml).not.toMatch(/pull_request|workflow_run|issue_comment|\bpush:|schedule:/);
    const condition = yaml.split('\n').find((line) => line.startsWith('    if:'))!;
    expect(condition).toContain("startsWith(github.event.release.tag_name, 'v')");
    expect(condition).toContain("github.ref == 'refs/heads/main'");
  });

  it('is read-only, uses only the release-preflight environment, and never touches production, release or approvals', () => {
    expect(yaml).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(yaml).not.toMatch(/contents: write|pull-requests|deployments|id-token/);
    expect(yaml).not.toContain('environment: production');
    expect(yaml.match(/^ {4}environment:/gm)).toHaveLength(1);
    expect(yaml).toContain('    environment: release-preflight\n');
    expect(yaml).not.toMatch(/GITHUB_TOKEN|github\.token|gh release|gh api/);
    expect(yaml).not.toMatch(/\bsecrets\.(?:SUPABASE_|CLOUDFLARE_|RELEASE_PLEASE)/);
    expect(yaml).not.toMatch(/wrangler|cf deploy|pnpm build|continue-on-error/);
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
          env: { PATH: process.env.PATH, RELEASE_TAG: 'v1.2.3', GITHUB_STEP_SUMMARY: summary }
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
      expect(runStep(`echo ${HEAD}`, tip(HEAD))).toEqual({ status: 0, stdout: '', summary: '' });
    });

    it('fails with an explicit STALE verdict when main moved', () => {
      const result = runStep(`echo ${HEAD}`, tip('b'.repeat(40)));
      expect(result.status).toBe(1);
      expect(result.summary).toContain('Verdict: STALE\nTag: v1.2.3\n');
      expect(result.stdout).toBe(result.summary);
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
