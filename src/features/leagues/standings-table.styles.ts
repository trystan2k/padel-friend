import * as stylex from '@stylexjs/stylex';

// Frame iIFHk in a List card: 12px block and 16px end padding, 8px between columns of
// 20 / fill / 28 / 58 / 36px. Below 360px the insets and gaps tighten, so names keep their words.
const narrow = '@media (max-width: 359px)';

export const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  // Scrolls only when even the numbers do not fit, such as at a very large text size.
  // Positioned, so the hidden texts scroll with their cells instead of widening the page.
  card: { position: 'relative', gap: 0, padding: 0, overflowX: 'auto' },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    fontVariantNumeric: 'tabular-nums',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  cell: {
    paddingBlock: 'var(--space-12)',
    paddingInlineStart: { default: 'var(--space-8)', [narrow]: 'var(--space-6)' },
    paddingInlineEnd: 0,
    fontWeight: 'var(--font-weight-regular)',
    textAlign: 'end',
    verticalAlign: 'middle',
    whiteSpace: 'nowrap'
  },
  first: {
    paddingInlineStart: { default: 'var(--space-16)', [narrow]: 'var(--space-12)' },
    textAlign: 'start'
  },
  last: { paddingInlineEnd: { default: 'var(--space-16)', [narrow]: 'var(--space-12)' } },
  player: { width: '100%', textAlign: 'start', whiteSpace: 'normal', overflowWrap: 'anywhere' },
  head: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  // The column widths of the frame; a wider number widens its column.
  placeWidth: { display: 'block', minWidth: 'var(--space-20)' },
  playedWidth: { display: 'block', minWidth: 'calc(var(--space-20) + var(--space-8))' },
  recordWidth: { display: 'block', minWidth: 'calc(var(--space-40) + var(--space-18))' },
  setsWidth: { display: 'block', minWidth: 'calc(var(--space-20) + var(--space-16))' },
  row: {
    borderTopWidth: 'var(--border-width-sm)',
    borderTopStyle: 'solid',
    borderTopColor: 'var(--color-hairline)'
  },
  self: { backgroundColor: 'var(--color-green-soft)' },
  placeValue: { fontWeight: 'var(--font-weight-extrabold)' },
  // The minimum keeps words readable: past it the card scrolls instead of the name column collapsing.
  name: { display: 'block', minWidth: '4em', fontWeight: 'var(--font-weight-semibold)' },
  nameSelf: { fontWeight: 'var(--font-weight-bold)' },
  tag: {
    marginInlineStart: 'var(--space-6)',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)'
  },
  note: {
    display: 'block',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  onSelf: { color: 'var(--color-text)' },
  record: { fontWeight: 'var(--font-weight-semibold)' },
  sets: { fontWeight: 'var(--font-weight-bold)' }
});
