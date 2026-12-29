import * as stylex from '@stylexjs/stylex';

const target = 'calc(var(--space-40) + var(--space-4))';

// Clubhouse registration and request surfaces (frames fo8Zn, SYMLa, tYXlh, xC04T, CLn9x,
// Za6r4, Cpd7L, t1ywa): radius-18 cards, radius-14 rows, sentence-case chips.
// Every value comes from a generated design token (semantic first, then primitive palette/space/
// typography); no literal colour, spacing, radius or type size is hardcoded here.
export const matchRegistrationStyles = stylex.create({
  panel: {
    boxSizing: 'border-box',
    display: 'grid',
    gap: 'var(--space-10)',
    padding: 'var(--space-16)',
    borderRadius: 'var(--radius-18)',
    backgroundColor: 'var(--color-surface)',
    overflowWrap: 'anywhere'
  },
  header: { display: 'grid', gap: 'var(--space-2)' },
  title: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontWeight: 'var(--font-weight-bold)',
    fontSize: 'var(--font-size-16)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  overflowButton: {
    width: target,
    minHeight: target,
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--color-text)'
  },
  reconfirmTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-8)',
    color: 'var(--color-green)'
  },
  refreshIcon: { width: 'var(--space-18)', height: 'var(--space-18)', flexShrink: 0 },
  reconfirmPlayer: {
    display: 'grid',
    gap: 'var(--space-4)',
    padding: 'var(--space-12)',
    borderRadius: 'var(--radius-14)',
    backgroundColor: 'var(--color-surface)'
  },
  reconfirmSummary: { margin: 0, fontWeight: 'var(--font-weight-semibold)' },
  badgeRow: {
    margin: 0,
    display: 'flex',
    flexWrap: 'wrap',
    gap: 'var(--space-6)',
    alignItems: 'center'
  },
  copy: { margin: 0, color: 'var(--color-muted)', fontSize: 'var(--font-size-14)' },
  meta: {
    margin: 0,
    fontSize: 'var(--font-size-13)',
    color: 'var(--color-muted)'
  },
  note: {
    margin: 0,
    fontSize: 'var(--font-size-13)',
    color: 'var(--color-muted)'
  },
  actions: { display: 'grid', gap: 'var(--space-8)', justifyItems: 'stretch' },
  // Side by side, stacked once a column would be too narrow for its label.
  actionsPair: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 7em), 1fr))',
    gap: 'var(--space-8)'
  },
  status: {
    display: 'block',
    fontSize: 'var(--font-size-13)',
    color: 'var(--color-muted)',
    ':empty': { display: 'none' }
  },
  queue: { display: 'grid', gap: 'var(--space-8)' },
  // Linked to from the organizer's own request.
  linkedTitle: { scrollMarginBlockStart: 'var(--space-16)' },
  queueHeader: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-8)'
  },
  requestList: { display: 'grid', gap: 'var(--space-8)', margin: 0, padding: 0, listStyle: 'none' },
  requestCard: {
    display: 'grid',
    gap: 'var(--space-8)',
    padding: 'var(--space-12)',
    borderRadius: 'var(--radius-14)',
    backgroundColor: 'var(--color-surface-2)'
  }
});
