import * as stylex from '@stylexjs/stylex';

const tap = 'calc(var(--space-40) + var(--space-8))';
const focus = {
  outline: 'var(--border-width-lg) solid var(--color-green)',
  outlineOffset: 'var(--space-2)'
};

export const communityStyles = stylex.create({
  page: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 16)',
    marginInline: 'auto',
    paddingInlineStart: 'max(var(--space-20), env(safe-area-inset-left))',
    paddingInlineEnd: 'max(var(--space-20), env(safe-area-inset-right))',
    // Matches Home, so the switcher sits level with the floating controls and the tabs clear them.
    paddingBlockStart: 'max(var(--space-18), env(safe-area-inset-top))',
    paddingBlockEnd: 'var(--space-20)',
    display: 'grid',
    gap: 'var(--space-14)',
    color: 'var(--color-text)',
    overflowWrap: 'anywhere'
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-8)'
  },
  headerGroup: { minWidth: 0 },
  srOnly: {
    position: 'absolute',
    width: 'var(--space-1)',
    height: 'var(--space-1)',
    overflow: 'hidden',
    clipPath: 'inset(50%)'
  },
  headerTitle: {
    minWidth: 0,
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-24)',
    lineHeight: 1.2
  },
  link: {
    boxSizing: 'border-box',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 'calc(var(--space-40) + var(--space-4))',
    minHeight: tap,
    paddingInline: 'var(--space-4)',
    color: 'var(--color-text)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    borderRadius: 'var(--radius-12)',
    textDecoration: 'none',
    textAlign: 'center',
    ':focus-visible': focus,
    ':hover': { textDecoration: 'underline' }
  },
  heading: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-18)'
  },
  body: { margin: 0, color: 'var(--color-muted)', fontSize: 'var(--font-size-14)' },
  stack: { display: 'grid', gap: 'var(--space-8)' },
  card: { display: 'grid', gap: 'var(--space-10)' },
  inline: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-8)', alignItems: 'center' },
  chip: {
    paddingBlock: 'var(--space-4)',
    paddingInline: 'var(--space-10)',
    borderRadius: 'var(--radius-12)',
    backgroundColor: 'var(--color-green-soft)',
    color: 'var(--color-text)',
    fontSize: 'var(--font-size-12)'
  },
  metrics: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: 'var(--space-8)',
    margin: 0
  },
  // Ex7RD: value above label. DOM keeps term before value for assistive tech; order flips visually.
  metricItem: { display: 'flex', flexDirection: 'column-reverse', gap: 'var(--space-2)' },
  metric: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-24)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  list: { margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 'var(--space-4)' },
  row: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    gap: 'var(--space-8)',
    alignItems: 'center',
    minHeight: 'calc(var(--space-40) + var(--space-20))',
    paddingBlock: 'var(--space-6)',
    paddingInline: 'var(--space-12)',
    borderRadius: 'var(--radius-12)',
    backgroundColor: 'var(--color-surface)'
  },
  self: { backgroundColor: 'var(--color-green-soft)' },
  // y4Zeg self row: position, initials avatar, identity, level.
  selfAvatarRow: { gridTemplateColumns: 'auto auto minmax(0, 1fr) auto' },
  selfAvatar: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 'calc(var(--space-40) + var(--space-4))',
    height: 'calc(var(--space-40) + var(--space-4))',
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-lime)',
    color: 'var(--color-green-deep)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  // Ex7RD: two equal actions that wrap when a translation needs the room.
  summaryActions: { alignItems: 'stretch' },
  summaryAction: {
    flex: '1 1 calc(var(--space-40) * 3)',
    minWidth: 0,
    // Narrower than the shared button padding, so "Create match" stays on one line at 390px.
    paddingInline: 'var(--space-12)'
  },
  noticeLink: {
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    textDecoration: 'none'
  },
  matchList: {
    margin: 0,
    padding: 0,
    listStyle: 'none',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    borderRadius: 'var(--radius-18)',
    backgroundColor: 'var(--color-surface)',
    overflow: 'hidden'
  },
  matchItem: {
    borderBlockStartWidth: { default: 'var(--border-width-sm)', ':first-child': 0 },
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: 'var(--color-hairline)'
  },
  match: {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-12)',
    minHeight: 'calc(var(--space-40) + var(--space-20) + var(--space-8))',
    paddingBlock: 'var(--space-8)',
    paddingInline: 'var(--space-16)',
    color: 'var(--color-text)',
    textDecoration: 'none',
    // Drawn inside the row: the list clips overflow to its rounded corners.
    ':focus-visible': {
      outline: 'var(--focus-width) solid var(--color-focus)',
      outlineOffset: 'calc(-1 * var(--space-4))'
    }
  },
  matchText: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    flex: 1,
    minWidth: 0
  },
  matchVenue: { fontSize: 'var(--font-size-16)', fontWeight: 'var(--font-weight-bold)' },
  chevron: {
    flexShrink: 0,
    width: 'var(--space-20)',
    height: 'var(--space-20)',
    color: 'var(--color-muted)'
  },
  // Ex7RD upcoming rows: a time column over a day column, then venue and participation.
  when: {
    display: 'grid',
    gap: 'var(--space-2)',
    justifyItems: 'start',
    // Fits "12:30 PM", so venue names line up in 12-hour locales.
    minWidth: 'calc(var(--space-40) + var(--space-32))'
  },
  whenTime: { fontSize: 'var(--font-size-16)', fontWeight: 'var(--font-weight-extrabold)' },
  whenDay: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)'
  }
});
