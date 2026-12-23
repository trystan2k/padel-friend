import { describe, expect, it } from 'vitest';
import { ENVIRONMENT, message, report } from '../scripts/preview-report.mjs';

const ENV = {
  GITHUB_API_URL: 'https://api.github.test',
  GITHUB_SERVER_URL: 'https://github.test',
  GITHUB_REPOSITORY: 'owner/repo',
  GITHUB_RUN_ID: '9',
  GITHUB_TOKEN: 'token',
  PR_NUMBER: '7',
  PR_SHA: 'a'.repeat(40),
  BUILD_RESULT: 'success',
  DEPLOY_RESULT: 'success',
  RESET_STARTED: 'true',
  PREVIEW_URL: 'https://padel-friend-preview.sub.workers.dev'
};
const RUN = 'https://github.test/owner/repo/actions/runs/9';

async function run(env: Record<string, string>, previous?: number) {
  const calls: Array<{ route: string; body?: Record<string, unknown> }> = [];
  await report({
    env: { ...ENV, ...env },
    fetch: async (url, options) => {
      const route = url.replace('https://api.github.test/repos/owner/repo', '');
      calls.push({ route, ...(options.body ? { body: JSON.parse(options.body) } : {}) });
      const list = previous === undefined ? [] : [{ payload: { pr: previous } }];
      return { ok: true, status: 200, json: async () => (options.body ? { id: 1 } : list) };
    }
  });
  return calls;
}
const routes = (calls: Array<{ route: string }>) => calls.map((call) => call.route);

describe('preview report', () => {
  it('comments URL and SHA, records the owner and tells the replaced PR', async () => {
    const calls = await run({}, 3);
    expect(calls[0]!.body!.body).toContain(ENV.PREVIEW_URL);
    expect(calls[0]!.body!.body).toContain(ENV.PR_SHA);
    expect(routes(calls)).toEqual([
      '/issues/7/comments',
      '/deployments?environment=' + ENVIRONMENT + '&per_page=1',
      '/deployments',
      '/deployments/1/statuses',
      '/issues/3/comments'
    ]);
    expect(calls[2]!.body).toMatchObject({
      ref: ENV.PR_SHA,
      environment: ENVIRONMENT,
      payload: { pr: 7 }
    });
    expect(calls[4]!.body!.body).toContain('#7');
  });

  it.each([undefined, 7])('tells no other PR when the previous owner is %s', async (previous) => {
    expect(routes(await run({}, previous)).filter((r) => r.endsWith('/comments'))).toEqual([
      '/issues/7/comments'
    ]);
  });

  it('reports the reason and leaves the owner alone when nothing was reset', async () => {
    const calls = await run(
      { DEPLOY_RESULT: 'failure', RESET_STARTED: '', DEPLOY_REASON: 'database project: paused' },
      3
    );
    expect(routes(calls)).toEqual(['/issues/7/comments']);
    expect(calls[0]!.body!.body).toContain('`database project: paused`');
    expect(calls[0]!.body!.body).toContain(RUN);
    expect(calls[0]!.body!.body).not.toContain('may be broken');
  });

  it('warns about a broken preview and moves ownership when it failed after the reset', async () => {
    const calls = await run({ DEPLOY_RESULT: 'failure', DEPLOY_REASON: 'deploy: cf exit 1' }, 3);
    expect(calls[0]!.body!.body).toContain('live preview may be broken');
    expect(calls[3]!.body).toMatchObject({ state: 'failure' });
    expect(routes(calls)).toContain('/issues/3/comments');
  });

  it('suggests merging main when the build or the guard fails', () => {
    const failed = { ...ENV, DEPLOY_RESULT: 'skipped', RESET_STARTED: '' };
    expect(message({ ...failed, BUILD_RESULT: 'failure' })).toContain('merge `main`');
    expect(
      message({ ...failed, DEPLOY_RESULT: 'failure', DEPLOY_REASON: 'check: worker name mismatch' })
    ).toContain('merge `main`');
  });

  it('says a stale request was skipped for the newer one and changed nothing', async () => {
    const env = { DEPLOY_RESULT: 'failure', RESET_STARTED: '', SUPERSEDED_BY: '12' };
    const calls = await run(env, 3);
    expect(routes(calls)).toEqual(['/issues/7/comments']);
    expect(calls[0]!.body!.body).toContain('newer `/deploy-preview` on #12');
    expect(calls[0]!.body!.body).not.toContain('failed');
    expect(message({ ...ENV, ...env, SUPERSEDED_BY: '7' })).toContain('on this PR');
  });

  it('does not blame a newer request for a cancelled run', () => {
    const text = message({ ...ENV, DEPLOY_RESULT: 'cancelled', RESET_STARTED: '' });
    expect(text).toContain('Comment `/deploy-preview` again');
    expect(text).not.toContain('newer');
    expect(message({ ...ENV, DEPLOY_RESULT: 'cancelled' })).toContain('may be broken');
  });

  it('fails when GitHub refuses a request', async () => {
    await expect(
      report({
        env: ENV,
        fetch: async () => ({ ok: false, status: 403, json: async () => ({}) })
      })
    ).rejects.toThrow('GitHub request failed: 403');
  });
});
