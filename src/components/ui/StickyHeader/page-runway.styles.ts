import * as stylex from '@stylexjs/stylex';

// A sticky header cannot leave its parent's box, so whatever follows <main> in the document would
// push it off at the bottom of the scroll. These pages extend <main> by that content's height and
// the follower overlaps the extension: same layout, header stays put.
const privacyLinkHeight = 'calc(var(--space-40) + var(--space-4) + var(--space-20))';
const tabBarHeight =
  'calc(var(--space-6) + var(--space-40) + var(--space-16) + max(var(--space-18), env(safe-area-inset-bottom)))';

export const pageRunway = stylex.create({
  // Before PrivacyLink, which pulls itself up by the same height.
  privacyLink: {
    minHeight: `calc(100dvh + ${privacyLinkHeight})`,
    '::after': { content: '""', flexShrink: 0, height: privacyLinkHeight }
  },
  // Stands in for the tab bar clearance, which steps aside (data-page-runway).
  tabBar: {
    minHeight: `calc(100vh + ${tabBarHeight})`,
    '::after': {
      content: '""',
      flexShrink: 0,
      height: tabBarHeight,
      marginBlockStart: 'calc(-1 * var(--space-14))'
    }
  },
  // Cancels a 14px flex gap before the runway.
  gap14: { '::after': { marginBlockStart: 'calc(-1 * var(--space-14))' } }
});
