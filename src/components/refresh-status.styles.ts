import * as stylex from '@stylexjs/stylex';

// Frame t0OTw "Notice gutter": 8px above, 20px sides, stretched across the page column.
export const refreshStatusStyles = stylex.create({
  gutter: {
    alignSelf: 'stretch',
    paddingBlockStart: 'var(--space-8)',
    paddingInline: 'var(--space-20)'
  },
  flush: { paddingInline: 0 },
  // No box of its own: an empty one would still take a gap of the page's column.
  noticeTarget: { display: 'contents' },
  underHeader: { paddingBlockStart: 0 },
  // The brand header has 24px sides.
  wide: {
    paddingInlineStart: 'max(var(--space-24), env(safe-area-inset-left, 0px))',
    paddingInlineEnd: 'max(var(--space-24), env(safe-area-inset-right, 0px))'
  },
  // The pull indicator there, which brings its own 8px above.
  topPill: {
    alignSelf: 'stretch',
    paddingBlockStart: {
      default:
        'calc(env(safe-area-inset-top, 0px) + var(--space-18) + var(--space-8) + var(--space-40) + var(--space-4))',
      [stylex.when.ancestor(':has([data-route-chrome="navigation"])')]:
        'env(safe-area-inset-top, 0px)'
    }
  },
  // No header above: below the floating language and theme controls (PreferenceControls),
  // which a page with its own navigation chrome hides.
  top: {
    paddingBlockStart: {
      default:
        'calc(env(safe-area-inset-top, 0px) + var(--space-18) + var(--space-8) + var(--space-40) + var(--space-4) + var(--space-8))',
      [stylex.when.ancestor(':has([data-route-chrome="navigation"])')]:
        'calc(env(safe-area-inset-top, 0px) + var(--space-8))'
    }
  }
});
