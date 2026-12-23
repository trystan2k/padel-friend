import { describe, expect, it } from 'vitest';
import { main, newerRequest } from '../scripts/preview-order.mjs';

const ENV = {
  GITHUB_API_URL: 'https://api.github.test',
  GITHUB_REPOSITORY: 'owner/repo',
  GITHUB_TOKEN: 'token',
  GITHUB_OUTPUT: '/output',
  COMMENT_ID: '100',
  COMMENT_CREATED_AT: '2026-12-01T10:00:00Z'
};

type Comment = Record<string, unknown>;
const comment = (id: number, pr: number, overrides: Comment = {}): Comment => ({
  id,
  body: '/deploy-preview',
  created_at: '2026-12-01T10:01:00Z',
  updated_at: '2026-12-01T10:01:00Z',
  author_association: 'COLLABORATOR',
  user: { login: 'dev' },
  issue_url: 'https://api.github.test/repos/owner/repo/issues/' + pr,
  ...overrides
});

function github(
  pages: Comment[][],
  {
    permission = 'write',
    pulls = {}
  }: { permission?: string; pulls?: Record<number, { state?: string; repo?: string } | 404> } = {}
) {
  const urls: string[] = [];
  const fetch = async (url: string) => {
    const route = url.replace('https://api.github.test/repos/owner/repo', '');
    urls.push(route);
    const reply = (body: unknown, status = 200) => ({
      ok: status === 200,
      status,
      json: async () => body
    });
    if (route.startsWith('/issues/comments?')) {
      return reply(pages[Number(/&page=(\d+)/.exec(route)![1]) - 1] ?? []);
    }
    if (route.startsWith('/collaborators/')) return reply({ permission });
    const pr = pulls[Number(/^\/pulls\/(\d+)$/.exec(route)![1])] ?? {};
    if (pr === 404) return reply({}, 404);
    return reply({
      state: pr.state ?? 'open',
      head: { repo: { full_name: pr.repo ?? 'owner/repo' } }
    });
  };
  return { urls, fetch };
}

describe('preview request ordering', () => {
  it('finds a newer accepted request on any PR, across pages', async () => {
    const noise = Array.from({ length: 100 }, (_, i) => comment(200 + i, 1, { body: 'hello' }));
    const h = github([noise, [comment(400, 8)]]);
    await expect(newerRequest({ env: ENV, fetch: h.fetch })).resolves.toBe(8);
    expect(h.urls[0]).toContain('since=' + encodeURIComponent(ENV.COMMENT_CREATED_AT));
  });

  it('matches the command as the workflow expression does, ignoring case', async () => {
    const h = github([[comment(101, 8, { body: '/Deploy-Preview' })]]);
    await expect(newerRequest({ env: ENV, fetch: h.fetch })).resolves.toBe(8);
  });

  it.each<[string, Comment, Parameters<typeof github>[1]]>([
    ['is itself', comment(100, 7), {}],
    ['is older', comment(99, 8), {}],
    ['is another text', comment(101, 8, { body: '/deploy-preview now' }), {}],
    ['was edited into the command', comment(101, 8, { updated_at: '2026-12-01T11:00:00Z' }), {}],
    ['is from an outsider', comment(101, 8, { author_association: 'NONE' }), {}],
    ['is from a user without write access', comment(101, 8), { permission: 'read' }],
    ['is on an issue', comment(101, 8), { pulls: { 8: 404 } }],
    ['is on a closed PR', comment(101, 8), { pulls: { 8: { state: 'closed' } } }],
    ['is on a fork PR', comment(101, 8), { pulls: { 8: { repo: 'fork/repo' } } }]
  ])('ignores a comment that %s', async (_label, other, options) => {
    await expect(
      newerRequest({ env: ENV, fetch: github([[other]], options).fetch })
    ).resolves.toBeUndefined();
  });

  it('stops a replaced run and records who replaced it', async () => {
    const appended: string[] = [];
    const io = {
      env: ENV,
      fetch: github([[comment(101, 8)]]).fetch,
      append: (_file: string, text: string) => void appended.push(text)
    };
    await expect(main(io)).rejects.toThrow('a newer /deploy-preview exists on #8');
    expect(appended).toEqual(['superseded_by=8\n']);
  });

  it('lets the newest run continue', async () => {
    const appended: string[] = [];
    await main({
      env: ENV,
      fetch: github([[]]).fetch,
      append: (_file, text) => void appended.push(text)
    });
    expect(appended).toEqual([]);
  });

  it('fails closed with a reason when GitHub cannot be asked', async () => {
    const appended: string[] = [];
    const io = {
      env: ENV,
      fetch: async () => ({ ok: false, status: 500, json: async () => ({}) }),
      append: (_file: string, text: string) => void appended.push(text)
    };
    await expect(main(io)).rejects.toThrow('GitHub request failed: 500');
    expect(appended).toEqual(['reason=order: GitHub request failed: 500\n']);
  });
});
