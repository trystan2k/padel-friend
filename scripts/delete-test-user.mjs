import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { resolveTarget, runCommand, withEnvFile } from './privacy-operator.mjs';

// Deletes a TEST account the operator owns through the normal erasure pipeline. It files the request
// as that user (a session minted with the service role) and verifies it without the mail challenge,
// so it must never be used for another person's account: real requests follow
// docs/privacy-request-runbook.md §2.

export const HELP = [
  'Usage: pnpm privacy:delete-test-user <email> [--env-file <path>] [--allow-production]',
  '',
  'Only for test accounts you own: there is no identity check. Deletion cannot be undone.',
  '',
  'Environment (shell or --env-file; the file wins): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_PUBLISHABLE_KEY. Non-local projects',
  'also need PRIVACY_OPERATOR_ALLOWED_PROJECTS, PRIVACY_OPERATOR_PRODUCTION_EVIDENCE and --allow-production.'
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

function accepted(result, step) {
  if (result?.status === 'ok') return result;
  throw new Error(/^[A-Z_]+$/.test(result?.code ?? '') ? result.code : step + '_FAILED');
}

/**
 * Request, verify, dry run and arm for one account. `confirm` receives the plan and must resolve to
 * true before anything destructive is armed; every earlier stop withdraws the request again.
 */
export async function deleteTestUser({ email, target, admin, userClient, confirm }) {
  const address = email.trim().toLowerCase();
  // Look up first: generateLink would CREATE an account for an unknown address.
  if (!(await findUser(admin, address))) throw new Error('USER_NOT_FOUND');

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

export async function main(rawArgv, shellEnv) {
  const { argv, env } = withEnvFile(rawArgv, shellEnv);
  const emails = argv.filter((arg) => !arg.startsWith('--'));
  if (argv.includes('--help') || emails.length !== 1) {
    console.log(HELP);
    return argv.includes('--help') ? 0 : 1;
  }
  const [email] = emails;
  const target = resolveTarget(env, { 'allow-production': argv.includes('--allow-production') });
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!publishableKey) throw new Error('PUBLISHABLE_KEY_MISSING');
  const options = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  };
  const result = await deleteTestUser({
    email,
    target,
    admin: createClient(target.url, target.key, options),
    userClient: createClient(target.url, publishableKey, options),
    confirm: async (plan) => {
      console.log(JSON.stringify({ project: target.projectRef, plan }, null, 2));
      const prompt = createInterface({ input: process.stdin, output: process.stdout });
      try {
        const answer = await prompt.question('This cannot be undone. Retype the email to delete: ');
        return answer.trim().toLowerCase() === email.trim().toLowerCase();
      } finally {
        prompt.close();
      }
    }
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== 'armed') return 1;
  console.log(
    [
      'Armed. The Worker cron deletes it within about 5 minutes (the approval expires after 15).',
      'Check with: pnpm privacy:operator list',
      'When the case is closed: pnpm privacy:operator record-response ' + result.reference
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
        error instanceof Error && /^[A-Z_]+$/.test(error.message) ? error.message : 'DELETE_FAILED'
      );
      process.exit(1);
    }
  );
}
