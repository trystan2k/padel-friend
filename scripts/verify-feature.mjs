import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { assertPreviewSecrets, validatePreviewTarget } from './preview-deploy-guard.mjs';

// Deterministic half of `/verify-feature` (PAF-408). The only hosted database it may write to is the
// PREVIEW project: every check here runs before any client or process is created. Errors carry fixed
// reasons and variable names only, never a value, command output or an argument.

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CREDENTIALS_FILE = path.join(repoRoot, '.env.operator.verify.local');
export const CA_FILE = path.join(repoRoot, 'scripts', 'supabase-root-2021-ca.crt');
const USAGE = 'usage: pnpm verify:feature <local|preview> <ID> [--slow-mo=<ms>]';
const TARGETS = ['local', 'preview'];
// The ID becomes a path under .verify/.
const ISSUE_ID = /^[A-Z]+-\d+$/;
const SLOW_MO = /^--slow-mo=(\d{1,5})$/;
const DEFAULT_SLOW_MO = 500;
// Same rule as the linked routing check in preview-database.mjs.
const POOLER_HOST = /^[a-z0-9-]+\.pooler\.supabase\.com$/;
const SECRETS = [
  'PREVIEW_SUPABASE_SERVICE_ROLE_KEY',
  'PREVIEW_SUPABASE_DB_PASSWORD',
  'PREVIEW_TEST_USER_PASSWORD',
  'PREVIEW_SUPABASE_POOLER_HOST'
];
const GITHUB_VARIABLES = [
  'PREVIEW_APP_ORIGIN',
  'PREVIEW_SUPABASE_PROJECT_REF',
  'PREVIEW_SUPABASE_URL'
];

class VerifyError extends Error {}
const fail = (reason) => {
  throw new VerifyError(reason);
};

export function parseArgs(argv) {
  const [target, id, option, ...rest] = argv;
  const slowMo = option === undefined ? undefined : SLOW_MO.exec(option)?.[1];
  if (rest.length > 0 || (option !== undefined && slowMo === undefined)) fail(USAGE);
  if (!TARGETS.includes(target) || !ISSUE_ID.test(id ?? '')) fail(USAGE);
  return { target, id, slowMo: slowMo === undefined ? DEFAULT_SLOW_MO : Number(slowMo) };
}

/** Preview credentials come from their own file only; the process environment is never consulted. */
export async function readCredentials(fs) {
  const name = path.basename(CREDENTIALS_FILE);
  let mode;
  try {
    ({ mode } = await fs.stat(CREDENTIALS_FILE));
  } catch {
    fail('credentials file missing: ' + name);
  }
  if ((mode & 0o077) !== 0) fail('credentials file readable by group or others: chmod 600 ' + name);
  try {
    return parseEnv(String(await fs.read(CREDENTIALS_FILE)));
  } catch {
    return fail('credentials file unreadable: ' + name);
  }
}

function assertPoolerHost(values) {
  if (!POOLER_HOST.test(values.PREVIEW_SUPABASE_POOLER_HOST ?? ''))
    fail('preview pooler host invalid (PREVIEW_SUPABASE_POOLER_HOST)');
}

/**
 * The guard refuses production but accepts any other hosted project, so ref, URL and origin must
 * also equal the GitHub `preview` environment. `gh(args)` resolves to stdout and rejects on failure.
 */
export async function assertPreviewTarget(values, gh) {
  let target;
  try {
    assertPreviewSecrets(values, SECRETS);
    target = validatePreviewTarget(values);
  } catch (error) {
    // Fixed reasons from the guard module, each naming the failing input.
    fail(error.message);
  }
  assertPoolerHost(values);
  let variables;
  try {
    const listed = JSON.parse(
      await gh(['variable', 'list', '--env', 'preview', '--json', 'name,value'])
    );
    variables = new Map(listed.map(({ name, value }) => [name, value]));
  } catch {
    fail('GitHub preview variables unavailable (gh variable list --env preview)');
  }
  for (const name of GITHUB_VARIABLES) {
    if (!variables.has(name)) fail('GitHub preview variable missing: ' + name);
    if (variables.get(name) !== values[name])
      fail('differs from the GitHub preview environment: ' + name);
  }
  return target;
}

/**
 * `pg` settings for the session pooler (the direct database host is IPv6 only). The project ref in
 * the user name selects the database, and the certificate must chain to Supabase's root CA.
 */
export async function previewConnection(values, fs) {
  assertPoolerHost(values);
  const host = values.PREVIEW_SUPABASE_POOLER_HOST;
  return {
    host,
    port: 5432,
    user: 'postgres.' + values.PREVIEW_SUPABASE_PROJECT_REF,
    password: values.PREVIEW_SUPABASE_DB_PASSWORD,
    database: 'postgres',
    ssl: { ca: String(await fs.read(CA_FILE)), servername: host, rejectUnauthorized: true }
  };
}
