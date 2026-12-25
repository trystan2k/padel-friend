import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { resolveTarget, runCommand, withEnvFile } from './privacy-operator.mjs';

// Operator shortcuts on one account, addressed by email, against whichever project the environment
// names (local, preview or production).
//
// `delete` erases a TEST account the operator owns through the normal erasure pipeline. It files the
// request as that user (a session minted with the service role) and verifies it without the mail
// challenge, so it must never be used for another person's account: real requests follow
// docs/privacy-request-runbook.md §2.

const OPERATIONS = ['delete', 'confirm'];

export const HELP = [
  'Usage: pnpm users:admin <operation> <email> [--env-file <path>] [--allow-production] [--run-sweep [--allow-remote-sweep]]',
  '',
  'Operations:',
  '  confirm   mark the account email as confirmed (no mail is sent; no proof of mailbox ownership)',
  '  delete    erase a TEST account you own: there is no identity check, and it cannot be undone',
  '            an account without a player profile is deleted at once',
  '',
  '  --run-sweep   delete only: run the erasure from this machine instead of waiting for the Worker',
  '                cron. Needed where there is no cron (preview, local). Processes every armed case.',
  '  --allow-remote-sweep',
  '                required with --run-sweep on any hosted project. Not meant for production,',
  '                where the Worker cron already runs.',
  '',
  'Environment (shell or --env-file; the file wins): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and',
  'SUPABASE_PUBLISHABLE_KEY for delete. Every hosted project, preview included, also needs',
  'PRIVACY_OPERATOR_ALLOWED_PROJECTS, PRIVACY_OPERATOR_PRODUCTION_EVIDENCE and --allow-production.'
].join('\n');

const PER_PAGE = 200;
const MAX_PAGES = 100;

async function findUser(admin, email) {
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PER_PAGE });
    if (error) throw new Error('USER_LIST_FAILED');
    const user = data.users.find((entry) => entry.email?.toLowerCase() === email);
    if (user) return user;
    if (data.users.length < PER_PAGE) return null;
  }
  throw new Error('USER_LIST_INCOMPLETE');
}

export async function confirmUser({ email, admin }) {
  const user = await findUser(admin, email.trim().toLowerCase());
  if (!user) throw new Error('USER_NOT_FOUND');
  if (user.email_confirmed_at) return { status: 'already_confirmed' };
  const { error } = await admin.auth.admin.updateUserById(user.id, { email_confirm: true });
  if (error) throw new Error('CONFIRM_FAILED');
  return { status: 'confirmed' };
}

function accepted(result, step) {
  if (result?.status === 'ok') return result;
  throw new Error(/^[A-Z_]+$/.test(result?.code ?? '') ? result.code : step + '_FAILED');
}

/**
 * Request, verify, dry run and arm for one account. `confirm` receives the plan and must resolve to
 * true before anything destructive is armed; every earlier stop withdraws the request again.
 * An account that never finished onboarding cannot file a request and has no player data: after the
 * same `confirm` its Auth user is deleted directly.
 */
export async function deleteTestUser({ email, target, admin, userClient, confirm }) {
  const address = email.trim().toLowerCase();
  // Look up first: generateLink would CREATE an account for an unknown address.
  const user = await findUser(admin, address);
  if (!user) throw new Error('USER_NOT_FOUND');

  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: address });
  if (link.error) throw new Error('SESSION_FAILED');
  const session = await userClient.auth.verifyOtp({
    token_hash: link.data.properties.hashed_token,
    type: 'email'
  });
  if (session.error) throw new Error('SESSION_FAILED');

  const request = await userClient.rpc('request_account_deletion', { p_command_id: randomUUID() });
  if (request.error) {
    const message = request.error.message;
    // The database refuses provisional players earlier, with another error.
    if (message === 'PRIVACY_REQUEST_ACCOUNT_REQUIRED') {
      if (!(await confirm({ profile: 'none', action: 'delete the Auth user' })))
        return { status: 'aborted' };
      const { error } = await admin.auth.admin.deleteUser(user.id, false);
      if (error) throw new Error('AUTH_DELETE_FAILED');
      return { status: 'removed' };
    }
    throw new Error(/^[A-Z_]+$/.test(message) ? message : 'REQUEST_FAILED');
  }
  const { reference, replayed } = request.data;
  // An existing case may be a real request: leave it to the runbook, with its identity check.
  if (replayed) throw new Error('OPEN_CASE_EXISTS');

  const operator = async (step, args, options = {}) =>
    accepted(
      await runCommand(admin, { command: step, positional: args, options }, target),
      step.replace('-', '_').toUpperCase()
    );

  let armed = false;
  try {
    const { code } = await operator('start-verification', [reference]);
    await operator('confirm-proof', [reference], { code, confirm: true });
    const { plan } = await operator('dry-run', [reference]);
    if (plan.blockers?.length) return { status: 'blocked', reference, blockers: plan.blockers };
    if (!(await confirm(plan))) return { status: 'aborted', reference };
    await operator('arm', [reference], { plan: JSON.stringify(plan) });
    armed = true;
    return { status: 'armed', reference };
  } finally {
    if (!armed) {
      const undo = await userClient.rpc('withdraw_my_deletion_request', {
        p_command_id: randomUUID()
      });
      if (undo.error) console.error('WITHDRAW_FAILED: run privacy:operator refuse ' + reference);
    }
  }
}

// The Worker's own processor, loaded through Vite because it is TypeScript.
async function workerSweep(admin, projectRef) {
  const { runnerImport } = await import('vite');
  const { module } = await runnerImport(
    fileURLToPath(
      new URL('../src/features/privacy-requests/privacy-processor.server.ts', import.meta.url)
    ),
    { configFile: false, envDir: false }
  );
  return module.sweepPrivacyRequestsOnSchedule({ client: admin, projectRef, env: {} });
}

/**
 * Runs the erasure sweep until the case closes or blocks. A pass can legitimately do nothing: the
 * processor waits for in-flight work to settle before it deletes.
 */
export async function finishDeletion({
  reference,
  admin,
  target,
  sweep = workerSweep,
  attempts = 60,
  intervalMs = 10_000
}) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await sleep(intervalMs);
    await sweep(admin, target.projectRef);
    const cases = await runCommand(admin, { command: 'list', positional: [], options: {} }, target);
    const entry = cases.find((item) => item.reference === reference);
    if (entry?.state === 'closed') return { status: 'deleted', reference };
    if (entry?.state === 'blocked')
      return { status: 'blocked', reference, blockers: [entry.blocker_code] };
  }
  return { status: 'pending', reference };
}

async function retypeToDelete(email, projectRef, plan) {
  console.log(JSON.stringify({ project: projectRef, plan }, null, 2));
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await prompt.question('This cannot be undone. Retype the email to delete: ');
    return answer.trim().toLowerCase() === email.trim().toLowerCase();
  } finally {
    prompt.close();
  }
}

export async function main(rawArgv, shellEnv) {
  const { argv, env } = withEnvFile(rawArgv, shellEnv);
  const [operation, email, ...extra] = argv.filter((arg) => !arg.startsWith('--'));
  const runSweep = argv.includes('--run-sweep');
  const badArguments =
    !OPERATIONS.includes(operation) ||
    !email ||
    extra.length > 0 ||
    (runSweep && operation !== 'delete');
  if (argv.includes('--help') || badArguments) {
    console.log(HELP);
    return argv.includes('--help') ? 0 : 1;
  }
  const target = resolveTarget(env, { 'allow-production': argv.includes('--allow-production') });
  // A hosted project may have its own cron, and the pass processes every armed case there.
  if (runSweep && target.projectRef !== 'local' && !argv.includes('--allow-remote-sweep'))
    throw new Error('REMOTE_SWEEP_FLAG_REQUIRED');
  const options = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  };
  const admin = createClient(target.url, target.key, options);

  if (operation === 'confirm') {
    const result = await confirmUser({ email, admin });
    console.log(JSON.stringify({ project: target.projectRef, ...result }, null, 2));
    return 0;
  }

  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!publishableKey) throw new Error('PUBLISHABLE_KEY_MISSING');
  const result = await deleteTestUser({
    email,
    target,
    admin,
    userClient: createClient(target.url, publishableKey, options),
    confirm: (plan) => retypeToDelete(email, target.projectRef, plan)
  });
  console.log(JSON.stringify(result, null, 2));
  // No profile: already gone, with no case to sweep or answer.
  if (result.status === 'removed') return 0;
  if (result.status !== 'armed') return 1;

  const closeHint =
    'When the case is closed: pnpm privacy:operator record-response ' + result.reference;
  if (runSweep) {
    console.log('Armed. Running the erasure from this machine; this can take a few minutes.');
    const outcome = await finishDeletion({ reference: result.reference, admin, target });
    console.log(JSON.stringify(outcome, null, 2));
    if (outcome.status !== 'deleted') return 1;
    console.log(closeHint);
    return 0;
  }
  console.log(
    [
      'Armed. The Worker cron deletes it within about 5 minutes (the approval expires after 15).',
      'Preview and local have no cron: use --run-sweep there (preview also --allow-remote-sweep).',
      'Check with: pnpm privacy:operator list',
      closeHint
    ].join('\n')
  );
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2), process.env).then(
    (code) => process.exit(code),
    (error) => {
      // Fixed codes only, as in privacy-operator.
      console.error(
        error instanceof Error && /^[A-Z_]+$/.test(error.message) ? error.message : 'ADMIN_FAILED'
      );
      process.exit(1);
    }
  );
}
