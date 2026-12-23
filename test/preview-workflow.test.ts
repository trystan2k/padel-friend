import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { classify } from '../scripts/ci-changes.mjs';

const workflow = readFileSync('.github/workflows/preview.yml', 'utf8');
const jobsSource = workflow.split('\njobs:\n')[1]!;
const jobNames = [...jobsSource.matchAll(/^  ([A-Za-z_][\w-]*):$/gm)].map((match) => match[1]!);
function job(name: string): string {
  const body = new RegExp(
    '^  ' + name + ':\\n([\\s\\S]*?)(?=^  [A-Za-z_][\\w-]*:\\n|(?![\\s\\S]))',
    'm'
  ).exec(jobsSource)?.[1];
  if (body === undefined) throw new Error('job not found: ' + name);
  return body;
}
const gate = job('gate');
const build = job('build');
const deploy = job('deploy');
const report = job('report');
const stepsOf = (body: string) => body.split(/^      - /m).slice(1);
const gateSteps = stepsOf(gate);
const buildSteps = stepsOf(build);
const deploySteps = stepsOf(deploy);
const steps = [...gateSteps, ...buildSteps, ...deploySteps, ...stepsOf(report)];
const executable = workflow
  .split('\n')
  .filter((line) => !line.trim().startsWith('#'))
  .join('\n');

const byName = (a: string, b: string) => a.localeCompare(b);
const stepName = (body: string) => /^name: (.*)$/m.exec(body)?.[1] ?? '';
function step(list: string[], name: string): string {
  const matches = list.filter((candidate) => stepName(candidate) === name);
  expect(matches).toHaveLength(1);
  return matches[0]!;
}
const runsOf = (list: string[]) =>
  list
    .map((candidate) => /^        run: (.*)$/m.exec(candidate)?.[1] ?? '')
    .filter((run) => run !== '' && run !== '|');
const envKeys = (body: string) =>
  [...(body.split(/^        env:\n/m)[1] ?? '').matchAll(/^          ([A-Z0-9_]+):/gm)].map(
    (match) => match[1]!
  );
const secretRefs = (body: string) =>
  [...body.matchAll(/\$\{\{ secrets\.([A-Z0-9_]+) \}\}/g)].map((match) => match[1]!);
const ARTIFACT = 'name: preview-build-${{ needs.gate.outputs.sha }}';

describe('preview workflow safety contract', () => {
  it('runs only from a PR comment, never automatically', () => {
    expect(workflow).toContain('on:\n  issue_comment:\n    types: [created]\n');
    expect(executable).not.toMatch(
      /^\s+(?:push|pull_request|pull_request_target|workflow_run|workflow_dispatch|schedule):/m
    );
    expect(jobNames).toEqual(['gate', 'build', 'deploy', 'report']);
  });

  it('accepts only the exact command on an open PR from a user with write access', () => {
    for (const predicate of [
      'github.event.issue.pull_request &&',
      "github.event.issue.state == 'open' &&",
      "github.event.comment.body == '/deploy-preview' &&",
      `contains(fromJSON('["OWNER","MEMBER","COLLABORATOR"]'), github.event.comment.author_association)`
    ])
      expect(gate).toContain(predicate);
    // The API permission check is the first step, so nothing happens for anyone else.
    expect(stepName(gateSteps[0]!)).toBe('Check the commenter can write');
    expect(gateSteps[0]).toContain('collaborators/$ACTOR/permission');
    expect(gateSteps[0]).toContain('admin|maintain|write) ;;');
    expect(gateSteps[0]).toContain('exit 1');
    expect(gateSteps[0]).not.toContain('gh pr comment');
    // Every other job hangs off the gate.
    expect(build).toContain('    needs: gate\n');
    expect(deploy).toContain('    needs: [gate, build]\n');
    expect(build).not.toMatch(/^    if:/m);
    expect(deploy).not.toMatch(/^    if:/m);
    expect(report).toContain("if: always() && needs.gate.result == 'success'\n");
  });

  it('refuses forks and pins the head SHA once', () => {
    const pin = step(gateSteps, 'Pin the PR head');
    expect(pin).toContain('.head.repo.full_name');
    expect(pin).toMatch(/!= "\$REPO" \]; then[\s\S]*exit 1/);
    expect(pin).toContain('.head.sha');
    expect(executable.match(/\.head\.sha/g)).toHaveLength(1);
    expect(step(buildSteps, 'Checkout PR head')).toContain('ref: ${{ needs.gate.outputs.sha }}');
  });

  it('keeps write permissions out of the jobs that handle PR code', () => {
    expect(workflow).toContain('permissions:\n  contents: read\n');
    expect(build).not.toContain('permissions:');
    // The deploy job only reads, and only the ordering step holds its token.
    expect(deploy).toContain(
      '    permissions:\n      contents: read\n      issues: read\n      pull-requests: read\n'
    );
    expect(deploy).not.toMatch(/: write/);
    expect(build).not.toMatch(/github\.token|GITHUB_TOKEN|GH_TOKEN/);
    expect(deploySteps.filter((item) => item.includes('github.token')).map(stepName)).toEqual([
      'Stop if a newer request exists'
    ]);
  });

  // issue_comment runs on the default branch, whose caches release workflows restore.
  it('gives no job any Actions cache access', () => {
    expect(executable.match(/cache-mode: \S+/g)).toEqual(['cache-mode: none']);
    expect(executable).toMatch(/^cache-mode: none$/m);
    expect(executable).not.toMatch(/cache:|actions\/cache/);
  });

  it('pins every action by full commit SHA and never persists credentials', () => {
    const uses = [...executable.matchAll(/uses: (\S+)/g)].map((match) => match[1]!);
    for (const reference of uses) expect(reference).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    const checkouts = steps.filter((candidate) => candidate.includes('actions/checkout@'));
    expect(checkouts).toHaveLength(3);
    for (const checkout of checkouts) expect(checkout).toContain('persist-credentials: false');
  });

  it('queues every deploy and skips one that a newer request replaced', () => {
    // `queue: max`: by default an older run reaching the job would cancel a newer pending one.
    expect(deploy).toContain(
      '    concurrency:\n      group: padel-friend-pr-preview\n      cancel-in-progress: false\n      queue: max\n'
    );
    expect(deploySteps.slice(0, 2).map(stepName)).toEqual([
      'Checkout trusted default branch',
      'Stop if a newer request exists'
    ]);
    const order = deploySteps[1]!;
    expect(order).toContain('run: node scripts/preview-order.mjs');
    expect(order).toContain('COMMENT_ID: ${{ github.event.comment.id }}');
    expect(report).toContain('SUPERSEDED_BY: ${{ needs.deploy.outputs.superseded_by }}');
    expect(executable.match(/concurrency:/g)).toHaveLength(1);
  });

  it('runs PR code only in a build job that references no secret', () => {
    expect(build).not.toMatch(/secrets\b/);
    expect(build).not.toMatch(/path: trusted|working-directory: trusted/);
    expect(runsOf(buildSteps)).toEqual(['pnpm install --frozen-lockfile', 'pnpm build:preview']);
    const envCheck = step(buildSteps, 'Reject local env files');
    expect(envCheck).toContain("-name '.env.*'");
    expect(envCheck).toContain("-name '.dev.vars.*'");
    const buildStep = step(buildSteps, 'Build preview artifact');
    expect(envKeys(buildStep).sort(byName)).toEqual(
      [
        'PREVIEW_APP_ORIGIN',
        'VITE_SUPABASE_URL',
        'VITE_SUPABASE_PUBLISHABLE_KEY',
        'VITE_TURNSTILE_SITE_KEY'
      ].sort(byName)
    );
  });

  it('never checks out, installs or builds PR code in the deploy job', () => {
    const checkout = step(deploySteps, 'Checkout trusted default branch');
    expect(checkout).toContain('path: trusted');
    expect(checkout).not.toContain('ref:');
    expect(deploy.match(/actions\/checkout@/g)).toHaveLength(1);
    expect(deploy).not.toMatch(/working-directory: pr|pnpm build/);
    expect(runsOf(deploySteps)).toEqual([
      'node scripts/preview-order.mjs',
      'pnpm install --frozen-lockfile',
      'node scripts/preview-deploy-guard.mjs preflight',
      'node scripts/preview-deploy-guard.mjs check',
      'node scripts/preview-database.mjs',
      'node scripts/preview-deploy-guard.mjs deploy',
      'node scripts/preview-deploy-guard.mjs verify'
    ]);
    for (const candidate of deploySteps.filter((item) => /^        run: /m.test(item)))
      expect(candidate).toContain('working-directory: trusted');
    expect(report).not.toMatch(/ref:|pnpm|environment:/);
  });

  it('hands over build output, migrations and sample seed as one SHA-named artifact', () => {
    const upload = step(buildSteps, 'Upload preview artifact');
    expect(upload).toContain(ARTIFACT);
    // The least common ancestor of these paths is pr/, which preserves the layout.
    expect([...upload.matchAll(/^            (\S+)$/gm)].map((match) => match[1])).toEqual([
      'pr/.cloudflare/output/',
      'pr/supabase/migrations/',
      'pr/supabase/preview-seed.sql'
    ]);
    expect(upload).toContain('include-hidden-files: true');
    expect(upload).toContain('if-no-files-found: error');
    const download = step(deploySteps, 'Download preview artifact');
    expect(download).toContain(ARTIFACT);
    expect(download).toContain('path: pr\n');
  });

  it('holds each secret only in the default-branch step that needs it', () => {
    const allowed: Record<string, string[]> = {
      'Preflight preview inputs': ['PREVIEW_CLOUDFLARE_ACCOUNT_ID'],
      'Reset and seed the preview database': [
        'PREVIEW_SUPABASE_ACCESS_TOKEN',
        'PREVIEW_SUPABASE_DB_PASSWORD',
        'PREVIEW_SUPABASE_SERVICE_ROLE_KEY',
        'PREVIEW_TEST_USER_PASSWORD',
        'PREVIEW_TESTER_EMAILS'
      ],
      'Deploy guarded preview Worker': [
        'PREVIEW_SUPABASE_SERVICE_ROLE_KEY',
        'PREVIEW_CLOUDFLARE_ACCOUNT_ID',
        'PREVIEW_CLOUDFLARE_API_TOKEN'
      ]
    };
    const holders = steps.filter((candidate) => secretRefs(candidate).length > 0);
    expect(
      Object.fromEntries(
        holders.map((candidate) => [stepName(candidate), secretRefs(candidate).sort(byName)])
      )
    ).toEqual(
      Object.fromEntries(
        Object.entries(allowed).map(([name, refs]) => [name, [...refs].sort(byName)])
      )
    );
    for (const holder of holders) expect(holder).toContain('working-directory: trusted');
    const preflight = step(deploySteps, 'Preflight preview inputs');
    expect([...preflight.matchAll(/secrets\.(\w+) != '' && 'present' \|\| ''/g)]).toHaveLength(5);
    expect(executable).not.toMatch(/(?:secrets|vars)\.(?!PREVIEW_)[A-Z]/);
  });

  it('deploys only through the guard, with the digest it recorded', () => {
    expect(executable).not.toMatch(/wrangler|cf deploy|--env/);
    expect(step(deploySteps, 'Deploy guarded preview Worker')).toContain(
      'GUARDED_OUTPUT_SHA256: ${{ steps.guard.outputs.output_sha256 }}'
    );
  });

  it('passes the failure reason and the reset marker to the report', () => {
    for (const id of ['order', 'preflight', 'guard', 'database', 'worker', 'verify'])
      expect(deploy).toContain('steps.' + id + '.outputs.reason');
    expect(deploy).toContain('reset_started: ${{ steps.database.outputs.reset_started }}');
    expect(report).toContain('RESET_STARTED: ${{ needs.deploy.outputs.reset_started }}');
    expect(report).toContain('DEPLOY_REASON: ${{ needs.deploy.outputs.reason }}');
    expect(report).toContain('deployments: write');
  });

  it('keeps preview files classified as code', () => {
    for (const file of [
      '.github/workflows/preview.yml',
      'scripts/preview-deploy-guard.mjs',
      'scripts/preview-database.mjs',
      'scripts/preview-report.mjs',
      'scripts/preview-order.mjs',
      'supabase/preview-seed.sql',
      'cloudflare.config.ts'
    ])
      expect(classify([file]).mode).toBe('code');
  });
});
