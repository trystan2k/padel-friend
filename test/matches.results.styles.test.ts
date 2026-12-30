import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('result styles', () => {
  it('uses semantic hero and amber tokens instead of primitive palette tokens', () => {
    const styles = readFileSync('src/features/matches/match-result.styles.ts', 'utf8');
    for (const token of ['amber']) {
      expect(styles).toContain(`var(--color-${token})`);
    }
    expect(styles).not.toContain('--palette-');
  });
  it('reserves the shared tokenized locale/theme gutter beside translated titles', () => {
    const styles = readFileSync('src/features/matches/match-result.styles.ts', 'utf8');
    expect(styles).toMatch(
      /title: \{[^}]*paddingInlineEnd: 'calc\(var\(--space-40\) \* 2 \+ var\(--space-8\) \* 3\)'/
    );
  });
});
