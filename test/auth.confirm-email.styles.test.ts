import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// jsdom has no layout or cascade, so these are pinned at the source level.
const styles = readFileSync('src/features/auth/confirm-email.styles.ts', 'utf8');

describe('confirm email styles', () => {
  // Only the same conditional key replaces the button's [aria-disabled] dimming.
  it('keeps the resend countdown at full opacity', () => {
    expect(styles).toMatch(/coolingDown: \{[^}]*'\[aria-disabled="true"\]': \{ opacity: 1 \}/);
  });

  it('keeps the 44px Change target from growing the address card', () => {
    expect(styles).toMatch(
      /change: \{[^}]*marginBlock: 'calc\(\(var\(--space-18\) - var\(--space-40\) - var\(--space-4\)\) \/ 2\)'/
    );
  });
});
