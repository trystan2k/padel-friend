import * as stylex from '@stylexjs/stylex';

// Frame NFoIh: 14/16 row with a 12px gap; tile, title over meta, then sets over the level change.
export const styles = stylex.create({
  row: {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-12)',
    width: '100%',
    paddingBlock: 'var(--space-14)',
    paddingInline: 'var(--space-16)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    textDecoration: 'none',
    // Drawn inside the row: the list card clips overflow to its rounded corners.
    ':focus-visible': {
      outline: 'var(--focus-width) solid var(--color-focus)',
      outlineOffset: 'calc(-1 * var(--space-4))'
    }
  },
  mutedGlyph: { color: 'var(--color-muted)' },
  // Text and score side by side; the score goes under the text once the column is narrow for the
  // text size, so the query measures in the body's own `em`.
  body: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    containerType: 'inline-size',
    fontSize: 'var(--font-size-16)'
  },
  content: {
    display: 'flex',
    flexDirection: { default: 'row', '@container (max-width: 13em)': 'column' },
    alignItems: { default: 'center', '@container (max-width: 13em)': 'stretch' },
    gap: 'var(--space-12)'
  },
  text: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: {
      default: 'calc(var(--space-40) * 3)',
      '@container (max-width: 13em)': 'auto'
    },
    minWidth: 0,
    overflowWrap: 'anywhere'
  },
  title: {
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  meta: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  // A long score wraps between sets: on a narrow row it gives way before the title and facts do.
  score: {
    maxWidth: { default: '50%', '@container (max-width: 13em)': '100%' },
    minWidth: 'min-content',
    display: 'flex',
    flexDirection: 'column',
    alignItems: { default: 'flex-end', '@container (max-width: 13em)': 'flex-start' },
    flexShrink: 100,
    gap: 'var(--space-2)',
    lineHeight: 'var(--font-line-height-comfortable)',
    textAlign: { default: 'end', '@container (max-width: 13em)': 'start' }
  },
  sets: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: { default: 'flex-end', '@container (max-width: 13em)': 'flex-start' },
    columnGap: 'var(--space-4)'
  },
  set: {
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    whiteSpace: 'nowrap'
  },
  change: { fontSize: 'var(--font-size-14)', fontWeight: 'var(--font-weight-bold)' },
  gain: { color: 'var(--color-green)' },
  loss: { color: 'var(--color-muted)' },
  positive: { color: 'var(--color-green)' },
  warning: { color: 'var(--color-amber)' },
  neutral: { color: 'var(--color-muted)' }
});
