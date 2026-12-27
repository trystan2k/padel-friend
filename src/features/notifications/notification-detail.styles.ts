import * as stylex from '@stylexjs/stylex';

// Notification detail frames (dkFFb match result, d0Qcrm level review, BjCo2 heading): top bar,
// 20px between blocks and at the sides, 28/800 title, 16px body and the shared sticky actions.
// Tokens only; every target is at least 44px.
const NARROW = '@media (max-width: 240px)';

export const detailStyles = stylex.create({
  page: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 12)',
    minHeight: '100dvh',
    marginInline: 'auto',
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)'
  },
  status: { display: 'flex', flexDirection: 'column', paddingInline: 'var(--space-20)' },
  content: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-20)',
    minWidth: 0,
    paddingBlockStart: 'var(--space-8)',
    paddingBlockEnd: 'var(--space-24)',
    paddingInline: 'var(--space-20)'
  },
  heading: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  meta: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 'var(--space-12)',
    minWidth: 0
  },
  received: {
    flex: '1 1 calc(var(--space-40) * 2)',
    minWidth: 0,
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere'
  },
  // Holds the widest of the "Unread" and "Read" pills in every language.
  pillSlot: {
    display: 'flex',
    flexShrink: 0,
    // On its own line at 200% text it starts with the column.
    justifyContent: { default: 'flex-end', [NARROW]: 'flex-start' },
    minWidth: 'calc(var(--space-40) * 2 + var(--space-20))'
  },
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
    fontSize: 'var(--font-size-16)',
    lineHeight: 'var(--font-line-height-body)',
    overflowWrap: 'anywhere'
  },
  section: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  card: { minWidth: 0, gap: 'var(--space-10)', overflowWrap: 'anywhere' },
  cardHeader: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 'var(--space-8)',
    minWidth: 0
  },
  cardTitle: {
    flex: '1 1 calc(var(--space-40) * 3)',
    minWidth: 0,
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  noteCard: { minWidth: 0, gap: 'var(--space-4)' },
  noteLabel: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  levelLine: { display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', margin: 0 },
  levelValue: {
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-4) var(--space-12)',
    margin: 0
  },
  label: { margin: 0, color: 'var(--color-muted)', fontSize: 'var(--font-size-14)' },
  value: {
    margin: 0,
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)',
    overflowWrap: 'anywhere'
  },
  note: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    overflowWrap: 'anywhere'
  },
  alert: {
    margin: 0,
    color: 'var(--color-red)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)'
  }
});
