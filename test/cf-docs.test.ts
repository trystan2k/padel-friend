import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The Wrangler toolchain is gone (PAF-255): operator and developer docs must not send anyone to its
// commands or to its build paths. Historical logs and plans are deliberately not read.
const docs = [
  'README.md',
  'ARCHITECTURE.md',
  'INITIAL_SETUP.md',
  'docs/production-release-runbook.md',
  'docs/release-preview-runbook.md',
  'docs/account-deletion-design.md',
  'docs/ci.md'
];

describe('operator and developer docs', () => {
  it.each(docs)('%s names no Wrangler command or Wrangler/Vite 1.x build path', (file) => {
    const body = readFileSync(file, 'utf8');
    expect(body).not.toMatch(
      /wrangler (?:secret|dev|deploy|versions|deployments|types)|\.wrangler|dist\/(?:server|client)|wrangler\.jsonc/
    );
  });

  it('points secret setup at the INITIAL_SETUP section that holds it', () => {
    const setup = readFileSync('INITIAL_SETUP.md', 'utf8');
    expect(setup).toMatch(/## 8\. Added-player invitations[^\n]*\n[\s\S]*?\*\*Service-role secret/);
    for (const file of ['INITIAL_SETUP.md', 'docs/production-release-runbook.md'])
      expect(readFileSync(file, 'utf8')).not.toMatch(/§4 step 1/);
  });
});
