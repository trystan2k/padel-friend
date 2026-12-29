import * as stylex from '@stylexjs/stylex';

// Height of the bottom tab bar, for everything that has to clear it (its own clearance and root
// scroll padding in tab-bar.styles, the PWA banner). Frame g76UL "Tab bar": 24px icons, 6px top
// pad + 56px controls + the bottom inset, never below the home-indicator. A wrapped bar is taller
// than any token can tell: TabBar publishes --tab-bar-height while it is.
export const tabBar = stylex.defineConsts({
  height:
    'var(--tab-bar-height, calc(var(--space-6) + var(--space-40) + var(--space-16) + max(var(--space-18), env(safe-area-inset-bottom))))'
});
