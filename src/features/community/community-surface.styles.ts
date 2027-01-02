import * as stylex from '@stylexjs/stylex';

export const communityStyles = stylex.create({
  page: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 16)',
    marginInline: 'auto',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    overflowWrap: 'anywhere'
  },
  // Under the shared head: the overview and the states without a community.
  content: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: 'var(--space-24)',
    paddingInlineStart: 'max(var(--space-24), env(safe-area-inset-left))',
    paddingInlineEnd: 'max(var(--space-24), env(safe-area-inset-right))',
    paddingBlockStart: 'var(--space-24)',
    paddingBlockEnd: 'var(--space-32)'
  },
  body: { margin: 0, color: 'var(--color-muted)', fontSize: 'var(--font-size-14)' },
  // Frame cd6KO.
  notMember: { lineHeight: 'var(--font-line-height-comfortable)' },
  card: { display: 'grid', gap: 'var(--space-10)' },
  // A region: its heading or first line, then its cards.
  group: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: 'var(--space-12)'
  },
  description: {
    margin: 0,
    fontSize: 'var(--font-size-16)',
    lineHeight: 'var(--font-line-height-body)',
    whiteSpace: 'pre-line'
  },
  pills: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 'var(--space-8)',
    margin: 0,
    padding: 0,
    listStyle: 'none'
  },
  pill: { display: 'flex', minWidth: 0 }
});
