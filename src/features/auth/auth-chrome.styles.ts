import * as stylex from '@stylexjs/stylex';

// Clubhouse auth frames (wzWLt, EGb2g, ieoni, FZlHy, ZthyR): 28px extrabold title, 16px muted body,
// and CTAs in the shared StickyActions bar. The pen's 44px status bar is device chrome, not app UI:
// it is never rendered here.

export const chromeStyles = stylex.create({
  page: {
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    minHeight: '100dvh',
    width: '100%',
    boxSizing: 'border-box',
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto',
    display: 'flex',
    flexDirection: 'column'
  },
  srOnly: {
    position: 'absolute',
    width: 'var(--space-1)',
    height: 'var(--space-1)',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap'
  },
  form: { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 },
  content: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-16)',
    padding: 'var(--space-16) var(--space-20) var(--space-20)'
  },
  // D1 frames (invitation, claim password, claim verify) stack their blocks 14px apart, not 16px,
  // and start 4px under the bar.
  contentTight: { gap: 'var(--space-14)', paddingBlockStart: 'var(--space-4)' },
  // The heading only takes programmatic focus (screen-reader announcement), it is not a control.
  headingFocus: { outline: 'none' },
  // Frame page heading: 6px between the 28px title and its 16px intro.
  heading: { display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' },
  title: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    overflowWrap: 'anywhere'
  },
  body: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-16)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  meta: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  error: {
    margin: 0,
    color: 'var(--color-red)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  // A note between two sticky actions (claim password: what skipping means).
  barNote: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    textAlign: 'center'
  }
});
