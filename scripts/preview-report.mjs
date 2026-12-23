import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Tells the PR how its `/deploy-preview` ended and tells the PR it replaced (PAF-265). The single
// preview's current owner is the latest GitHub deployment in the `pr-preview` environment. A PR
// owns it once it reset the database, even when the deploy then failed.

export const ENVIRONMENT = 'pr-preview';
const OLDER_BRANCH = 'If the branch predates the preview environment, merge `main` into it.';

export function message(env) {
  const run =
    env.GITHUB_SERVER_URL + '/' + env.GITHUB_REPOSITORY + '/actions/runs/' + env.GITHUB_RUN_ID;
  const sha = '`' + env.PR_SHA + '`';
  if (env.DEPLOY_RESULT === 'success')
    return (
      'Preview deployed: ' +
      env.PREVIEW_URL +
      '\nCommit ' +
      sha +
      '. The preview database was reset. [Run](' +
      run +
      ')'
    );
  if (env.SUPERSEDED_BY)
    return (
      'Preview of ' +
      sha +
      ' was not deployed: there is a newer `/deploy-preview` on ' +
      (env.SUPERSEDED_BY === env.PR_NUMBER ? 'this PR' : '#' + env.SUPERSEDED_BY) +
      ', which takes its place. Nothing was changed. [Run](' +
      run +
      ')'
    );
  if (env.DEPLOY_RESULT === 'cancelled' && env.RESET_STARTED !== 'true')
    return (
      'Preview of ' +
      sha +
      ' was cancelled before it changed anything. Comment `/deploy-preview` again to retry. [Run](' +
      run +
      ')'
    );
  const reason =
    env.BUILD_RESULT !== 'success'
      ? 'The build failed. ' + OLDER_BRANCH
      : (env.DEPLOY_REASON
          ? 'Reason: `' + env.DEPLOY_REASON + '`.'
          : 'See the workflow log for the reason.') +
        (env.DEPLOY_REASON?.startsWith('check:') ? ' ' + OLDER_BRANCH : '');
  return (
    'Preview of ' +
    sha +
    ' failed. ' +
    reason +
    (env.RESET_STARTED === 'true'
      ? '\n**The preview database was already reset, so the live preview may be broken.** Deploy again to repair it.'
      : '') +
    '\n[Run](' +
    run +
    ')'
  );
}

export async function report({ env, fetch }) {
  const pr = Number(env.PR_NUMBER);
  const api = async (route, body) => {
    const response = await fetch(env.GITHUB_API_URL + '/repos/' + env.GITHUB_REPOSITORY + route, {
      method: body ? 'POST' : 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + env.GITHUB_TOKEN
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000)
    });
    if (!response.ok) throw new Error('GitHub request failed: ' + response.status);
    return response.json();
  };
  const comment = (number, text) => api('/issues/' + number + '/comments', { body: text });

  await comment(pr, message(env));
  if (env.DEPLOY_RESULT !== 'success' && env.RESET_STARTED !== 'true') return;

  const [latest] = await api('/deployments?environment=' + ENVIRONMENT + '&per_page=1');
  const previous = latest?.payload?.pr;
  const deployment = await api('/deployments', {
    ref: env.PR_SHA,
    environment: ENVIRONMENT,
    payload: { pr },
    auto_merge: false,
    required_contexts: []
  });
  await api('/deployments/' + deployment.id + '/statuses', {
    state: env.DEPLOY_RESULT === 'success' ? 'success' : 'failure',
    environment_url: env.PREVIEW_URL
  });
  if (Number.isInteger(previous) && previous !== pr)
    await comment(
      previous,
      'The shared preview now belongs to #' +
        pr +
        ': this PR is no longer deployed there. Comment `/deploy-preview` to take it back.'
    );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  report({ env: process.env, fetch: globalThis.fetch }).catch((error) => {
    process.stderr.write('[preview-report] ' + error.message + '\n');
    process.exitCode = 1;
  });
