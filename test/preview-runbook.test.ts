import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Drift contract for the owner guide: the workflow is the source of truth for the GitHub names the
// owner must create, so the guide's marked table has to match it exactly.
const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const guide = read('docs/preview-runbook.md');
const workflow = read('.github/workflows/preview.yml');

const byName = (a: string, b: string) => a.localeCompare(b);

describe('preview guide', () => {
  it('lists exactly the GitHub variables and secrets the workflow consumes', () => {
    const consumed = new Set(
      [...workflow.matchAll(/\b(vars|secrets)\.(PREVIEW_[A-Z0-9_]+)/g)].map(
        (match) => (match[1] === 'vars' ? 'variable ' : 'secret ') + match[2]
      )
    );
    const table =
      /<!-- preview-github-inputs:start -->([\s\S]*?)<!-- preview-github-inputs:end -->/.exec(
        guide
      )?.[1];
    const documented = [
      ...(table ?? '').matchAll(/^\| `([A-Z0-9_]+)`\s*\| (variable|secret)\s*\|/gm)
    ].map((match) => match[2] + ' ' + match[1]);
    expect(consumed.size).toBeGreaterThan(0);
    expect(documented.sort(byName)).toEqual([...consumed].sort(byName));
  });

  it('is linked from the entry documents', () => {
    for (const entry of ['README.md', 'INITIAL_SETUP.md'])
      expect(read(entry)).toContain('docs/preview-runbook.md');
  });

  it('names the exact command, Worker and callback URL', () => {
    expect(guide).toContain('`/deploy-preview`');
    expect(guide).toContain('`padel-friend-preview`');
    expect(guide).toContain('`<PREVIEW_APP_ORIGIN>/auth/callback`');
  });

  it('blames the service key only on stages that use it first', () => {
    const rows = guide.split('\n').filter((line) => line.startsWith('|'));
    for (const reason of [
      'database probe: bucket listing failed',
      'database storage: bucket listing failed',
      'database storage: bucket removal failed'
    ])
      expect(rows.some((row) => row.includes(reason))).toBe(true);
    expect(rows.find((row) => row.includes('database users:'))).not.toMatch(/service key/i);
  });

  it('contains placeholders only, never real-looking secret values', () => {
    for (const shape of [
      /sb_secret_[A-Za-z0-9]/,
      /sb_publishable_[A-Za-z0-9]/,
      /\bsbp_[A-Za-z0-9_]{8}/,
      /\bcfat_[A-Za-z0-9]{8}/,
      /\beyJ[\w-]{10,}\.[\w-]+\./,
      /\b[0-9a-f]{32}\b/
    ])
      expect(guide).not.toMatch(shape);
  });
});
