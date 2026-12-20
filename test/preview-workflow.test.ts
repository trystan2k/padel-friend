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
const build = job('build');
const deploy = job('deploy');
const stepsOf = (body: string) => body.split(/^      - /m).slice(1);
const buildSteps = stepsOf(build);
const deploySteps = stepsOf(deploy);
const steps = [...buildSteps, ...deploySteps];
const withoutComments = (source: string) =>
  source
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');
const executable = withoutComments(workflow);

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
const rawSecretRefs = (body: string) =>
  [...body.matchAll(/\$\{\{ secrets\.([A-Z0-9_]+) \}\}/g)].map((match) => match[1]!);
const ARTIFACT = 'name: preview-build-${{ github.event.workflow_run.head_sha }}';

const PUBLIC = [
  'PREVIEW_APP_ORIGIN',
  'PREVIEW_SUPABASE_PROJECT_REF',
  'PREVIEW_SUPABASE_URL',
  'PREVIEW_SUPABASE_PUBLISHABLE_KEY'
];

describe('preview workflow safety contract', () => {
  it('triggers on completed CI, reads contents only, and has a build job then a deploy job', () => {
    expect(workflow).toContain(
      'on:\n  workflow_run:\n    workflows: [CI]\n    types: [completed]\n'
    );
    expect(workflow).toContain('run-name: Preview @ ${{ github.event.workflow_run.head_sha }}\n');
    expect(workflow).toContain('permissions:\n  contents: read\n');
    expect(workflow.match(/permissions:/g)).toHaveLength(1);
    expect(jobNames).toEqual(['build', 'deploy']);
    expect(workflow).not.toMatch(/^concurrency:/m);
    expect(build).toContain('    environment: preview\n');
    expect(build).not.toContain('concurrency:');
    expect(deploy).toContain('    needs: build\n');
    expect(deploy).toContain('    environment: preview\n');
    expect(deploy).toContain(
      '    concurrency:\n      group: padel-friend-preview-release\n      cancel-in-progress: false\n'
    );
    expect(workflow).not.toMatch(/<<:|[&*][A-Za-z_]/);
  });

  it('gates on successful same-repository pull_request CI for the exact release branch', () => {
    const condition = build.split('\n').find((line) => line.startsWith('    if:'))!;
    for (const predicate of [
      "github.event.workflow_run.conclusion == 'success'",
      "github.event.workflow_run.event == 'pull_request'",
      "github.event.workflow_run.head_branch == 'release-please--branches--main--components--padel-friend'",
      'github.event.workflow_run.head_repository.full_name == github.repository'
    ])
      expect(condition).toContain(predicate);
    expect(executable.match(/release-please--branches--main/g)).toHaveLength(1);
    expect(executable).not.toMatch(/startsWith|contains\(/);
    // Deploy inherits the gate through needs; a condition of its own could bypass a skipped build.
    expect(deploy).not.toMatch(/^    if:/m);
  });

  it('pins every action by full commit SHA and never persists credentials', () => {
    const uses = [...executable.matchAll(/uses: (\S+)/g)].map((match) => match[1]!);
    expect(uses).toHaveLength(8);
    for (const reference of uses) expect(reference).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    const checkouts = steps.filter((candidate) => candidate.includes('actions/checkout@'));
    expect(checkouts).toHaveLength(2);
    for (const checkout of checkouts) expect(checkout).toContain('persist-credentials: false');
  });

  // workflow_run runs get read-only default-branch caches unless a cache-mode opts out; release code
  // runs here, so a write-capable value would allow poisoning caches that release.yml restores.
  it('never opts out of the read-only cache default for workflow_run', () => {
    const modes = [...executable.matchAll(/cache-mode["']?\s*:\s*([^\n#]*)/g)].map((match) =>
      match[1]!.trim()
    );
    expect(modes.filter((mode) => mode !== 'read')).toEqual([]);
  });

  it('keeps both jobs free of caches and GitHub tokens', () => {
    expect(executable).not.toMatch(
      /cache:|actions\/cache|GITHUB_ENV|GITHUB_PATH|github\.token|GITHUB_TOKEN|RELEASE_PLEASE_TOKEN/
    );
  });

  it('runs each job in the guarded step order', () => {
    expect(buildSteps.map(stepName)).toEqual([
      'Checkout release head',
      'Reject local env files',
      'Set up pnpm',
      'Set up Node',
      'Install release dependencies',
      'Build preview artifact',
      'Upload preview artifact'
    ]);
    expect(deploySteps.map(stepName)).toEqual([
      'Checkout trusted default branch',
      'Set up pnpm',
      'Set up Node',
      'Install trusted tooling',
      'Download preview artifact',
      'Preflight preview inputs',
      'Guard generated Worker configuration',
      'Apply pending preview migrations',
      'Deploy guarded preview Worker',
      'Verify deployed Worker and Supabase project',
      'Report incomplete preview release'
    ]);
    expect(runsOf(buildSteps)).toEqual(['pnpm install --frozen-lockfile', 'pnpm build']);
    expect(runsOf(deploySteps)).toEqual([
      'pnpm install --frozen-lockfile',
      'node scripts/preview-deploy-guard.mjs preflight',
      'node scripts/preview-deploy-guard.mjs check',
      'node scripts/preview-migrations.mjs',
      'node scripts/preview-deploy-guard.mjs deploy',
      'node scripts/preview-deploy-guard.mjs verify'
    ]);
  });

  it('runs release code only in a build job that references no secret', () => {
    expect(build).not.toMatch(/secrets\b/);
    expect(build).not.toMatch(/path: trusted|working-directory: trusted/);
    const checkout = step(buildSteps, 'Checkout release head');
    expect(checkout).toContain('ref: ${{ github.event.workflow_run.head_sha }}');
    expect(checkout).toContain('path: release');
    const envCheck = step(buildSteps, 'Reject local env files');
    expect(envCheck).toContain("-name '.env.*'");
    expect(envCheck).toContain("-name '.dev.vars'");
    expect(envCheck).toContain('exit 1');
  });

  it('never checks out, installs or builds release code in the deploy job', () => {
    const checkout = step(deploySteps, 'Checkout trusted default branch');
    expect(checkout).toContain('path: trusted');
    expect(checkout).not.toContain('ref:');
    expect(deploy.match(/actions\/checkout@/g)).toHaveLength(1);
    expect(deploy).not.toMatch(/working-directory: release|pnpm build|ref: \$\{\{/);
    expect(step(deploySteps, 'Install trusted tooling')).toContain('working-directory: trusted');
    for (const candidate of deploySteps.filter((item) => /^        run: (?!\|)/m.test(item)))
      expect(candidate).toContain('working-directory: trusted');
    expect(deploy).toContain('RELEASE_ROOT: ${{ github.workspace }}/release');
    expect(executable).not.toMatch(/ref: (main|latest)|git checkout/);
  });

  it('hands the build over as a SHA-named, short-lived artifact including the hidden pointer', () => {
    const upload = step(buildSteps, 'Upload preview artifact');
    expect(upload).toContain(
      'uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9'
    );
    expect(upload).toContain(ARTIFACT);
    // The least common ancestor of these paths is release/, which preserves the layout.
    expect([...upload.matchAll(/^            (\S+)$/gm)].map((match) => match[1])).toEqual([
      'release/.wrangler/deploy/config.json',
      'release/dist/client/',
      'release/dist/server/',
      'release/supabase/migrations/'
    ]);
    expect(upload).toContain('include-hidden-files: true');
    expect(upload).toContain('if-no-files-found: error');
    expect(upload).toContain('retention-days: 3');
    const download = step(deploySteps, 'Download preview artifact');
    expect(download).toContain(
      'uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333'
    );
    expect(download).toContain(ARTIFACT);
    expect(download).toContain('path: release\n');
  });

  it('consumes only preview-namespaced environment variables and secrets', () => {
    const names = [...executable.matchAll(/(?:vars|secrets)\.([A-Z0-9_]+)/g)].map(
      (match) => match[1]!
    );
    for (const name of names) expect(name).toMatch(/^PREVIEW_/);
    expect(new Set(names)).toEqual(
      new Set([
        ...PUBLIC,
        'PREVIEW_SUPABASE_ACCESS_TOKEN',
        'PREVIEW_SUPABASE_DB_PASSWORD',
        'PREVIEW_SUPABASE_SERVICE_ROLE_KEY',
        'PREVIEW_CLOUDFLARE_ACCOUNT_ID',
        'PREVIEW_CLOUDFLARE_API_TOKEN'
      ])
    );
  });

  it('builds with public preview values only', () => {
    const buildStep = step(buildSteps, 'Build preview artifact');
    expect(buildStep).toContain('working-directory: release');
    expect(envKeys(buildStep).sort(byName)).toEqual(
      [
        'CLOUDFLARE_ENV',
        'CLOUDFLARE_INCLUDE_PROCESS_ENV',
        'CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV',
        'PREVIEW_APP_ORIGIN',
        'VITE_SUPABASE_URL',
        'VITE_SUPABASE_PUBLISHABLE_KEY',
        'VITE_TURNSTILE_SITE_KEY'
      ].sort(byName)
    );
    expect(buildStep).toContain('CLOUDFLARE_ENV: preview');
    expect(buildStep).toContain("CLOUDFLARE_INCLUDE_PROCESS_ENV: 'false'");
    expect(buildStep).toContain("CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false'");
    expect(buildStep).toContain("VITE_TURNSTILE_SITE_KEY: ''");
    expect(buildStep).toContain('VITE_SUPABASE_URL: ${{ vars.PREVIEW_SUPABASE_URL }}');
    expect(buildStep).toContain(
      'VITE_SUPABASE_PUBLISHABLE_KEY: ${{ vars.PREVIEW_SUPABASE_PUBLISHABLE_KEY }}'
    );
  });

  it('holds each secret only in default-branch scripts that need it', () => {
    const allowed: Record<string, string[]> = {
      'Preflight preview inputs': ['PREVIEW_CLOUDFLARE_ACCOUNT_ID'],
      'Apply pending preview migrations': [
        'PREVIEW_SUPABASE_ACCESS_TOKEN',
        'PREVIEW_SUPABASE_DB_PASSWORD'
      ],
      'Deploy guarded preview Worker': [
        'PREVIEW_SUPABASE_SERVICE_ROLE_KEY',
        'PREVIEW_CLOUDFLARE_ACCOUNT_ID',
        'PREVIEW_CLOUDFLARE_API_TOKEN'
      ],
      'Verify deployed Worker and Supabase project': [
        'PREVIEW_CLOUDFLARE_ACCOUNT_ID',
        'PREVIEW_CLOUDFLARE_API_TOKEN'
      ]
    };
    const holders = steps.filter((candidate) => rawSecretRefs(candidate).length > 0);
    expect(
      Object.fromEntries(
        holders.map((candidate) => [stepName(candidate), rawSecretRefs(candidate).sort(byName)])
      )
    ).toEqual(
      Object.fromEntries(
        Object.entries(allowed).map(([name, refs]) => [name, [...refs].sort(byName)])
      )
    );
    for (const holder of holders) {
      expect(deploySteps).toContain(holder);
      expect(holder).toContain('working-directory: trusted');
      expect(holder).toMatch(/run: node scripts\/preview-(?:deploy-guard|migrations)\.mjs/);
    }
    // Preflight sees presence markers for every secret except the account ID shape it validates.
    const preflight = step(deploySteps, 'Preflight preview inputs');
    expect([...preflight.matchAll(/secrets\.(\w+) != '' && 'present' \|\| ''/g)]).toHaveLength(4);
  });

  it('migrates before deploying and deploys only the validated file via the script', () => {
    expect(executable).not.toMatch(/wrangler (?:deploy|versions)|--env|--name|--config/);
    expect(step(deploySteps, 'Deploy guarded preview Worker')).toContain(
      'GUARDED_CONFIG_SHA256: ${{ steps.guard.outputs.config_sha256 }}'
    );
    const script = readFileSync('scripts/preview-deploy-guard.mjs', 'utf8');
    expect(script).toMatch(/'--config',\s*checked\.configPath,\s*'--secrets-file',\s*secretsFile/);
    expect(script).not.toMatch(/'--env'|'--name'|'-e'|'-n'/);
    expect(script.indexOf('GUARDED_CONFIG_SHA256')).toBeLessThan(script.indexOf("'wrangler'"));
  });

  it('reports incomplete releases without secrets', () => {
    const report = step(deploySteps, 'Report incomplete preview release');
    expect(report).toContain(
      "if: always() && (steps.migrate.outcome == 'failure' || (steps.migrate.outcome == 'success' && steps.verify.outcome != 'success'))"
    );
    expect(report).not.toMatch(/secrets\.|working-directory/);
    expect(report).toContain('Preview migration failed');
    expect(report).toContain('Preview release incomplete after migration');
  });

  it('keeps preview scripts classified as code and release metadata as a release lane', () => {
    for (const file of [
      '.github/workflows/preview.yml',
      'scripts/preview-deploy-guard.mjs',
      'scripts/preview-migrations.mjs',
      'test/preview-workflow.test.ts',
      'wrangler.jsonc',
      'vite.config.ts'
    ])
      expect(classify([file]).mode).toBe('code');
    expect(
      classify(['release-please-manifest.json', 'CHANGELOG.md', 'package.json'], {
        headRef: 'release-please--branches--main',
        headRepo: 'owner/repo',
        baseRepo: 'owner/repo'
      }).mode
    ).toBe('release');
  });
});

type WranglerConfig = Record<string, unknown> & { env: { preview: Record<string, unknown> } };
const wrangler: WranglerConfig = JSON.parse(
  readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '')
);

describe('wrangler preview environment', () => {
  it('leaves the production top-level values unchanged', () => {
    expect(wrangler).toMatchObject({
      name: 'padel-friend',
      main: 'src/server.ts',
      triggers: { crons: ['*/5 * * * *'] },
      vars: { APP_ORIGIN: 'https://app.padelfriend.es', WEB_PUSH_ENABLED: 'true' }
    });
    expect(Object.keys(wrangler.env)).toEqual(['preview']);
  });

  it('states explicit non-production preview values with no routes or domains', () => {
    const preview = wrangler.env.preview;
    expect(preview).toEqual({
      name: 'padel-friend-preview',
      workers_dev: true,
      preview_urls: false,
      observability: { enabled: true },
      triggers: { crons: [] },
      vars: {
        APP_ORIGIN: 'https://preview.invalid',
        WEB_PUSH_ENABLED: 'false',
        WEB_PUSH_VAPID_PUBLIC_KEY: '',
        WEB_PUSH_VAPID_KEY_ID: '',
        WEB_PUSH_VAPID_SUBJECT: ''
      }
    });
    expect(JSON.stringify(preview)).not.toMatch(
      /padelfriend\.es|route|custom_domain|zone|BJLwThv|trystan2k/
    );
  });

  it('injects the origin only in the preview mode of cloudflare.config.ts at build time', () => {
    // Behavior is pinned in test/cloudflare-config.test.ts; this guards the wiring.
    const config = readFileSync('cloudflare.config.ts', 'utf8');
    expect(config.match(/process\.env\.PREVIEW_APP_ORIGIN/g)).toHaveLength(1);
    expect(config).toMatch(/mode === 'preview'[\s\S]*process\.env\.PREVIEW_APP_ORIGIN/);
    expect(readFileSync('vite.config.ts', 'utf8')).not.toContain('PREVIEW_APP_ORIGIN');
  });
});
