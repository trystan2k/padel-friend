import * as stylex from '@stylexjs/stylex';

export const rootStyles = stylex.create({
  pageHeader: {
    minWidth: 0,
    // Reserve room for the global chips only where they intersect the widest (640px) content column:
    // viewports under 640px + 2 x (chips 96px + 18px inset).
    paddingInlineEnd: {
      default: 0,
      '@media (max-width: 879px)': 'calc(var(--space-40) * 2 + var(--space-8) * 3)'
    },
    overflowWrap: 'anywhere'
  },
  // An error screen without a header starts below the floating controls (PreferenceControls), which
  // would cover its first lines.
  belowChips: {
    paddingBlockStart: {
      default:
        'calc(env(safe-area-inset-top, 0px) + var(--space-18) + var(--space-8) + var(--space-40) + var(--space-4) + var(--space-8))',
      [stylex.when.ancestor(':has([data-route-chrome="navigation"])')]:
        'max(var(--space-20), env(safe-area-inset-top, 0px))'
    }
  }
});
