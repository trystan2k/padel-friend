import * as stylex from '@stylexjs/stylex';

// Frame Ryxgx: radius-18 surface card; a 44px initial tile, name over meta, and a trailing action.
export const styles = stylex.create({
  card: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-10)',
    minWidth: 0,
    padding: 'var(--space-14)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    borderRadius: 'var(--radius-18)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)'
  },
  // The action drops under the text when a long label leaves no room for it.
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-12)' },
  info: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    flex: '1 1 calc(var(--space-40) * 2)',
    minWidth: 0
  },
  name: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    overflowWrap: 'anywhere'
  },
  meta: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere'
  },
  // As tall as a button, so a pill that replaces one leaves the card's height alone.
  action: {
    display: 'flex',
    alignItems: 'center',
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    marginInlineStart: 'auto'
  }
});
