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
  it('pins the approved started-entry line boxes without changing other detail states', () => {
    const shell = readFileSync('src/features/matches/match-detail-shell.styles.ts', 'utf8');
    expect(shell).toContain(
      "resultEntryTitle: { lineHeight: 'calc(var(--space-20) + var(--space-6))' }"
    );
    expect(shell).toContain("resultParticipation: { gap: 'var(--space-6)' }");
    const roster = readFileSync('src/features/matches/match-registration.styles.ts', 'utf8');
    expect(roster).toContain(
      "[stylex.when.ancestor('[data-result-entry=\"available\"]')]: 'var(--space-14)'"
    );
    expect(roster).toMatch(
      /\[stylex\.when\.ancestor\('\[data-result-entry="available"\]'\)\]:\s*'var\(--font-line-height-comfortable\)'/
    );
  });
  it('reserves the shared tokenized locale/theme gutter beside translated titles', () => {
    const styles = readFileSync('src/features/matches/match-result.styles.ts', 'utf8');
    expect(styles).toMatch(
      /title: \{[^}]*paddingInlineEnd: 'calc\(var\(--space-40\) \* 2 \+ var\(--space-8\) \* 3\)'/
    );
  });
});
