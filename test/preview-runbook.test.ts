import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Drift contract for the owner guide: the workflow is the source of truth for the GitHub names the
// owner must create, so the guide's marked table has to match it exactly. Prose is not tested beyond
// the policy statements whose loss would make an owner provision something unsafe.
const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const guide = read('docs/release-preview-runbook.md');
const workflow = read('.github/workflows/preview.yml');
const readme = read('README.md');
const setup = read('INITIAL_SETUP.md');

const byName = (a: string, b: string) => a.localeCompare(b);

function documentedInputs(): string[] {
  const table =
    /<!-- preview-github-inputs:start -->([\s\S]*?)<!-- preview-github-inputs:end -->/.exec(
      guide
    )?.[1];
  return [...(table ?? '').matchAll(/^\| `([A-Z0-9_]+)`\s*\| (variable|secret)\s*\|/gm)].map(
    (match) => match[2] + ' ' + match[1]
  );
}

describe('release preview guide', () => {
  it('lists exactly the GitHub variables and secrets the workflow consumes', () => {
    const consumed = new Set(
      [...workflow.matchAll(/\b(vars|secrets)\.(PREVIEW_[A-Z0-9_]+)/g)].map(
        (match) => (match[1] === 'vars' ? 'variable ' : 'secret ') + match[2]
      )
    );
    expect(consumed.size).toBeGreaterThan(0);
    expect(documentedInputs().sort(byName)).toEqual([...consumed].sort(byName));
  });

  it('is linked from the entry documents', () => {
    for (const entry of [readme, setup]) expect(entry).toContain('docs/release-preview-runbook.md');
  });

  it('keeps the critical policy statements', () => {
    expect(guide).toContain('per-Worker Editor only');
    expect(guide).toContain('restricted to `main` only');
    expect(guide).toContain('signups disabled');
    expect(guide).toContain('invited testers');
    expect(guide).toContain('## 8. Cleanup and teardown');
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

  it('never reintroduces the deploy-time preview environment recipe', () => {
    for (const document of [guide, readme, setup])
      expect(document).not.toMatch(/wrangler[^\n`]*--env[ =]preview/);
  });
});
