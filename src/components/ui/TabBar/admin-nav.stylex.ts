import * as stylex from '@stylexjs/stylex';

// Community admin's floating navigation, without the safe area. Its pages pad by it, and the root
// scroll padding (tab-bar.styles) keeps focus clear of it.
export const adminNav = stylex.defineConsts({
  clearance: 'calc(var(--space-20) + var(--space-40) + var(--space-16) + var(--space-40))'
});
