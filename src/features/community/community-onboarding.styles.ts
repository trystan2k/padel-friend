import * as stylex from '@stylexjs/stylex';

export const ui = stylex.create({
  page: {
    boxSizing: 'border-box',
    minHeight: '100dvh',
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto',
    paddingInline: 'var(--space-20)',
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    display: 'flex',
    flexDirection: 'column'
  },
  // The shared top bar spans the page gutters.
  bar: { marginInline: 'calc(-1 * var(--space-20))' },
  content: {
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    gap: 'var(--space-12)',
    minWidth: 0,
    paddingBlockStart: 'var(--space-4)'
  },
  form: {
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    gap: 'var(--space-12)',
    paddingBlockStart: 'var(--space-4)'
  },
  progress: { display: 'flex', gap: 'var(--space-6)' },
  segment: {
    flex: 1,
    height: 'var(--space-6)',
    borderRadius: 'var(--radius-8)',
    backgroundColor: 'var(--color-green)'
  },
  step: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  title: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    overflowWrap: 'anywhere'
  },
  help: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-16)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  results: { display: 'grid', gap: 'var(--space-12)', minWidth: 0 },
  // StickyActions spans the page gutters.
  actions: { marginInline: 'calc(-1 * var(--space-20))' },
  status: { margin: 0, fontSize: 'var(--font-size-14)', color: 'var(--color-green)' },
  error: { margin: 0, fontSize: 'var(--font-size-14)', color: 'var(--color-red)' },
  label: { fontSize: 'var(--font-size-15)', fontWeight: 'var(--font-weight-bold)' },
  visibilityCard: { display: 'grid', gap: 'var(--space-12)' },
  radioGroup: { display: 'grid', gap: 'var(--space-12)' }
});
