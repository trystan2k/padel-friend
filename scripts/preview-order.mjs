import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Newest `/deploy-preview` wins (PAF-265). Builds finish in any order, so a queued deploy asks
// before it changes anything whether a later comment, on any PR, will deploy instead; if so it
// stops. "Later comment that will deploy" means one that passes the workflow's gate.

const COMMAND = '/deploy-preview';
const ASSOCIATIONS = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const WRITE = ['admin', 'maintain', 'write'];

/** The PR number of the first newer accepted request, or undefined. */
export async function newerRequest({ env, fetch }) {
  const get = async (route, optional = false) => {
    const response = await fetch(env.GITHUB_API_URL + '/repos/' + env.GITHUB_REPOSITORY + route, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + env.GITHUB_TOKEN
      },
      signal: AbortSignal.timeout(30_000)
    });
    if (optional && response.status === 404) return undefined;
    if (!response.ok) throw new Error('GitHub request failed: ' + response.status);
    return response.json();
  };
  const since = encodeURIComponent(env.COMMENT_CREATED_AT);
  for (let page = 1; ; page += 1) {
    const comments = await get('/issues/comments?since=' + since + '&per_page=100&page=' + page);
    for (const comment of comments) {
      if (
        comment.id <= Number(env.COMMENT_ID) ||
        // Workflow expressions compare strings ignoring case; only new comments trigger a run.
        comment.body?.toLowerCase() !== COMMAND ||
        comment.created_at !== comment.updated_at ||
        !ASSOCIATIONS.includes(comment.author_association)
      )
        continue;
      const { permission } = await get('/collaborators/' + comment.user.login + '/permission');
      if (!WRITE.includes(permission)) continue;
      const number = Number(comment.issue_url.split('/').pop());
      const pr = await get('/pulls/' + number, true);
      if (pr?.state === 'open' && pr.head.repo?.full_name === env.GITHUB_REPOSITORY) return number;
    }
    if (comments.length < 100) return undefined;
  }
}

export async function main({ env, fetch, append }) {
  let newer;
  try {
    newer = await newerRequest({ env, fetch });
  } catch (error) {
    append(env.GITHUB_OUTPUT, 'reason=order: ' + error.message + '\n');
    throw error;
  }
  if (newer === undefined) return;
  append(env.GITHUB_OUTPUT, 'superseded_by=' + newer + '\n');
  throw new Error('a newer ' + COMMAND + ' exists on #' + newer);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main({ env: process.env, fetch: globalThis.fetch, append: appendFileSync }).catch((error) => {
    process.stderr.write('[preview-order] ' + error.message + '\n');
    process.exitCode = 1;
  });
