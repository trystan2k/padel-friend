import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// jsdom has no layout, so the geometry a sticky bar depends on is pinned at the source level.
const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

describe('pages under a sticky top bar', () => {
  it.each([
    'features/statistics/statistics-player.styles.ts',
    'features/statistics/statistics-history.styles.ts',
    'features/level-reviews/level-review-clubhouse.styles.ts',
    'features/leagues/league.styles.ts',
    'features/privacy-requests/account-deletion.styles.ts'
  ])('%s leaves no top padding for the bar to slide through', (path) => {
    expect(source(path)).toMatch(
      /^ {2}page: \{[^}]*padding: '0 var\(--space-20\) var\(--space-20\)'/m
    );
  });

  it('keeps only the safe area above the community admin bar', () => {
    const styles = source('features/community/community-admin.styles.ts');
    expect(styles).toContain("paddingBlockStart: 'env(safe-area-inset-top)'");
    expect(styles).not.toContain('max(var(--space-4), env(safe-area-inset-top))');
  });
});

describe('screens without a top bar', () => {
  it.each([
    ['features/leagues/league', 'features/leagues/LeagueRouteStates.tsx'],
    ['features/community/community-admin', 'features/community/CommunityAdmin.tsx']
  ])('%s state screens keep their own top inset', (styles, screen) => {
    expect(source(`${styles}.styles.ts`)).toContain(
      "statePage: { paddingBlockStart: 'max(var(--space-20), env(safe-area-inset-top))' }"
    );
    expect(source(screen).match(/styles\.page, styles\.statePage/g)).toHaveLength(2);
  });
});

describe('public header at narrow widths', () => {
  // At 320px the 24px wordmark wraps beside the controls, which then sit off centre.
  it('steps the wordmark down beside the floating controls', () => {
    expect(source('components/ui/AppHeader/app-header.styles.ts')).toMatch(
      /beforeControls: \{[^}]*\{[^}]*'@media \(max-width: 359px\)': 'var\(--font-size-18\)'/
    );
  });
});
