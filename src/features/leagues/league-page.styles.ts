import * as stylex from '@stylexjs/stylex';

// Frames ywfn7, DGxOS and F3: 8/20/32 inset around blocks 24px apart.
export const styles = stylex.create({
  page: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto',
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)'
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-24)',
    minWidth: 0,
    padding: 'var(--space-8) var(--space-20) var(--space-32)',
    // `break-word`, not `anywhere`: the full table keeps its column widths and scrolls.
    overflowWrap: 'break-word'
  },
  section: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  rule: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-body)'
  },
  sectionTitle: {
    margin: 0,
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-tight)'
  },
  error: {
    margin: 0,
    color: 'var(--color-red)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  options: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)' },
  focusable: {
    borderRadius: 'var(--radius-18)',
    ':focus-visible': {
      outline: 'var(--border-width-lg) solid var(--color-green)',
      outlineOffset: 'var(--space-2)'
    }
  },
  about: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)' },
  description: {
    margin: 0,
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)'
  }
});
