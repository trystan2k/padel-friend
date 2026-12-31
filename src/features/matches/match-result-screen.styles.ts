import * as stylex from '@stylexjs/stylex';

// Frames sLXK7, DsXAh, pSEXy, alZmm and JXjNs: one column under the top bar, 24 rhythm, 20 gutter.
export const resultScreenStyles = stylex.create({
  page: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 16)',
    minHeight: '100dvh',
    marginInline: 'auto',
    fontFamily: 'var(--font-family-body)',
    color: 'var(--color-text)',
    overflowWrap: 'anywhere'
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    gap: 'var(--space-24)',
    minWidth: 0,
    paddingBlockStart: 'var(--space-8)',
    paddingBlockEnd: 'var(--space-24)',
    paddingInlineStart: 'max(var(--space-20), env(safe-area-inset-left))',
    paddingInlineEnd: 'max(var(--space-20), env(safe-area-inset-right))'
  },
  section: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  message: {
    margin: 0,
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)',
    fontWeight: 'var(--font-weight-semibold)',
    color: 'var(--color-muted)',
    textAlign: 'center'
  },
  error: { color: 'var(--color-red)' }
});
