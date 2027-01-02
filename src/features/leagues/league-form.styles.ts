import * as stylex from '@stylexjs/stylex';

// Frames ik5JC, MYsDp, PmItI and uhI5g: a full-height column under the top bar, fields 20px apart
// and the sticky actions at the bottom.
export const styles = stylex.create({
  page: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    minHeight: '100dvh',
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto',
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)'
  },
  form: { display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0 },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-20)',
    minWidth: 0,
    padding: 'var(--space-8) var(--space-20) var(--space-32)',
    overflowWrap: 'anywhere'
  },
  group: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-8)',
    minWidth: 0
  },
  // Side by side while both fit; a narrow screen stacks them.
  dates: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 'var(--space-12)'
  },
  date: { flex: '1 1 calc(var(--space-40) * 3.5)', minWidth: 0 },
  caption: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  lockReason: {
    margin: 0,
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  visuallyHidden: {
    position: 'absolute',
    width: 'var(--space-1)',
    height: 'var(--space-1)',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap'
  },
  // The frames' bar keeps its own 20px inset on a page without a gutter.
  notice: { margin: 'var(--space-8) var(--space-20) 0' }
});
