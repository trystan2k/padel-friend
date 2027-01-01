import * as stylex from '@stylexjs/stylex';

export const styles = stylex.create({
  card: { gap: 'var(--space-10)', minWidth: 0, overflowWrap: 'anywhere' },
  page: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-14)',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto',
    padding: '0 var(--space-20) var(--space-20)',
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)'
  },
  // Loading and error states have no top bar to give them a top inset.
  statePage: { paddingBlockStart: 'max(var(--space-20), env(safe-area-inset-top))' },
  title: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-17)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-tight)',
    overflowWrap: 'anywhere'
  },
  context: {
    margin: 0,
    paddingInlineStart: 'var(--space-12)',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    overflowWrap: 'anywhere'
  },
  content: { display: 'flex', flexDirection: 'column', gap: 'var(--space-14)', minWidth: 0 },
  sectionTitle: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)'
  },
  text: { margin: 0, fontSize: 'var(--font-size-15)', overflowWrap: 'anywhere' },
  errorText: {
    margin: 0,
    color: 'var(--color-red)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    overflowWrap: 'anywhere'
  },
  successText: {
    margin: 0,
    padding: 'var(--space-12) var(--space-14)',
    borderRadius: 'var(--radius-14)',
    backgroundColor: 'var(--color-green-soft)',
    color: 'var(--color-green-ink)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  textLink: { alignSelf: 'flex-start' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-8)' },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-8)',
    margin: 0,
    padding: 0,
    listStyle: 'none'
  },
  entryGroup: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    borderRadius: 'var(--radius-18)',
    backgroundColor: 'var(--color-surface)',
    overflow: 'hidden'
  },
  entryDivider: {
    borderBlockStartWidth: 'var(--border-width-sm)',
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: 'var(--color-hairline)'
  }
});
