import { readFileSync } from 'node:fs';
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
