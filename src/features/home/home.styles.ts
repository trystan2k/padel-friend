import * as stylex from '@stylexjs/stylex';

export const homeStyles = stylex.create({
  // Holds the header and the content, so the sticky header stays for the whole page.
  root: {
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)'
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-24)',
    paddingBlockStart: 'var(--space-8)',
    paddingBlockEnd: 'var(--space-32)',
    paddingInlineStart: 'max(var(--space-24), env(safe-area-inset-left, 0px))',
    paddingInlineEnd: 'max(var(--space-24), env(safe-area-inset-right, 0px))'
  },
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    scrollMarginBlockStart: 'var(--space-12)'
  },
  // Activity (community surface) keeps its own heading row.
  sectionHeading: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-6)'
  },
  sectionTitle: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  rows: { gap: 0, margin: 0, padding: 0, listStyle: 'none', overflow: 'hidden' },
  rowItem: {
    ':not(:first-child)': {
      borderBlockStartWidth: 'var(--border-width-sm)',
      borderBlockStartStyle: 'solid',
      borderBlockStartColor: 'var(--color-hairline)'
    }
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-8)',
    margin: 0,
    padding: 0,
    listStyle: 'none'
  },
  card: { gap: 'var(--space-6)', overflowWrap: 'anywhere' },
  cardTitle: {
    margin: 0,
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  meta: { margin: 0, fontSize: 'var(--font-size-12)', color: 'var(--color-muted)' },
  body: { margin: 0, fontSize: 'var(--font-size-14)' }
});
