import * as stylex from '@stylexjs/stylex';

const REDUCED = '@media (prefers-reduced-motion: reduce)';

// Frame DTXlk: surface, 28px top corners, hairline border, 40x4 grabber, 20px rhythm.
export const styles = stylex.create({
  scrim: {
    position: 'fixed',
    inset: 0,
    zIndex: 20,
    backgroundColor: 'var(--color-scrim)',
    opacity: { default: 1, '[data-starting-style]': 0, '[data-ending-style]': 0 },
    transitionProperty: 'opacity',
    transitionDuration: { default: '250ms', [REDUCED]: '0s' }
  },
  viewport: {
    position: 'fixed',
    inset: 0,
    zIndex: 21,
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    // Set by Base UI while an on-screen keyboard covers the bottom of the page.
    paddingBlockEnd: 'var(--drawer-keyboard-inset, 0px)'
  },
  sheet: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-20)',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 11)',
    maxHeight: '100%',
    // Only scrolls as a whole when even a short content area does not fit, such as at 200% zoom.
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    overflowWrap: 'anywhere',
    paddingBlockStart: 'var(--space-10)',
    paddingBlockEnd: 'calc(var(--space-24) + env(safe-area-inset-bottom, 0px))',
    paddingInline: 'var(--space-20)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    borderStartStartRadius: 'var(--radius-28)',
    borderStartEndRadius: 'var(--radius-28)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)',
    // The sheet takes focus as a container; its controls draw their own rings.
    outline: 'none',
    fontFamily: 'var(--font-family-body)',
    transform: {
      default: 'translateY(var(--drawer-swipe-movement-y, 0px))',
      '[data-starting-style]': 'translateY(100%)',
      '[data-ending-style]': 'translateY(100%)'
    },
    transitionProperty: 'transform',
    transitionDuration: { default: '250ms', '[data-swiping]': '0s', [REDUCED]: '0s' }
  },
  grabber: {
    flexShrink: 0,
    alignSelf: 'center',
    width: 'var(--space-40)',
    height: 'var(--space-4)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-hairline)'
  },
  head: { display: 'flex', flexDirection: 'column', flexShrink: 0, gap: 'var(--space-4)' },
  title: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-22)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  description: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)'
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-20)',
    minWidth: 0,
    minHeight: 'var(--space-40)',
    flexShrink: 1,
    flexBasis: 'auto',
    overflowY: 'auto',
    // Room for the focus ring of a control at the edge of the scrolling area.
    padding: 'var(--space-6)',
    margin: 'calc(-1 * var(--space-6))'
  },
  actions: { display: 'flex', flexDirection: 'column', flexShrink: 0, gap: 'var(--space-8)' }
});
