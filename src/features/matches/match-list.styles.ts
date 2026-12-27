import * as stylex from '@stylexjs/stylex';

const target = 'calc(var(--space-40) + var(--space-4))';

// Clubhouse match lists (frames ENn8Q, kYI9H, uePpj, w25dY): 20px gutter, 12px rhythm, the shared
// SegmentedNav and day headers. The card has its own styles.
export const matchListStyles = stylex.create({
  page: {
    boxSizing: 'border-box',
    display: 'grid',
    gap: 'var(--space-12)',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 16)',
    marginInline: 'auto',
    paddingInlineStart: 'max(var(--space-20), env(safe-area-inset-left))',
    paddingInlineEnd: 'max(var(--space-20), env(safe-area-inset-right))',
    paddingBlockStart: 'max(var(--space-4), env(safe-area-inset-top))',
    paddingBlockEnd: 'var(--space-20)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    overflowWrap: 'anywhere'
  },
  header: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-8)',
    minHeight: target
  },
  title: {
    minWidth: 0,
    margin: 0,
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-tight)'
  },
  newAction: { flexShrink: 0 },
  list: { display: 'grid', gap: 'var(--space-12)' },
  group: { display: 'grid', gap: 'var(--space-8)' },
  day: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 'var(--space-8)'
  },
  dayTitle: {
    margin: 0,
    fontSize: 'var(--font-size-17)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  dayCount: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  chips: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 'var(--space-6)',
    alignItems: 'center',
    margin: 0
  },
  chipNote: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  meta: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 1.4
  },
  empty: {
    boxSizing: 'border-box',
    display: 'grid',
    justifyItems: 'start',
    gap: 'var(--space-12)',
    padding: 'var(--space-16)',
    borderRadius: 'var(--radius-18)',
    backgroundColor: 'var(--color-surface)'
  },
  emptyIcon: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 'calc(var(--space-40) + var(--space-16))',
    height: 'calc(var(--space-40) + var(--space-16))',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-surface-2)',
    color: 'var(--color-muted)'
  },
  emptyTitle: { margin: 0, fontSize: 'var(--font-size-18)', fontWeight: 'var(--font-weight-bold)' },
  emptyAction: { width: 'fit-content' },
  fullWidth: { width: '100%' }
});
