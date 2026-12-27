import * as stylex from '@stylexjs/stylex';

// Frames C7wg0X and Rr2FY: 14/16 inset, 12px gap, 40px leading slot, title line with time and dot.
export const styles = stylex.create({
  // The ring is the row's: drawn inside, because lists clip to their corners.
  row: {
    position: 'relative',
    boxSizing: 'border-box',
    display: 'flex',
    // At 200% text the content goes under the tile and takes the whole row.
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 'var(--space-12)',
    width: '100%',
    paddingBlock: 'var(--space-14)',
    paddingInline: 'var(--space-16)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    outline: {
      default: null,
      [stylex.when.descendant(':focus-visible')]: 'var(--focus-width) solid var(--color-focus)'
    },
    outlineOffset: 'calc(-1 * var(--space-4))'
  },
  slot: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: 'var(--space-40)',
    height: 'var(--space-40)'
  },
  imageTile: { overflow: 'hidden' },
  image: { width: '100%', height: '100%', objectFit: 'cover' },
  text: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'calc(var(--space-40) * 3)',
    minWidth: 0,
    overflowWrap: 'anywhere'
  },
  // The time drops under the title when the title would get too narrow beside it.
  titleLine: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 'var(--space-8)'
  },
  title: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'calc(var(--space-40) * 2)',
    minWidth: 0,
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  unreadTitle: { fontWeight: 'var(--font-weight-bold)' },
  link: {
    color: 'inherit',
    textDecoration: 'none',
    outline: 'none',
    // Stretches the link's hit area over the whole row.
    '::after': { content: '""', position: 'absolute', inset: 0 }
  },
  state: {
    display: 'flex',
    flexShrink: 0,
    alignItems: 'center',
    gap: 'var(--space-6)',
    minHeight: 'var(--space-24)'
  },
  time: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    whiteSpace: 'nowrap'
  },
  dot: {
    flexShrink: 0,
    width: 'var(--space-8)',
    height: 'var(--space-8)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: {
      default: 'var(--color-green)',
      '@media (forced-colors: active)': 'CanvasText'
    }
  },
  meta: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  // Above the stretched link.
  actions: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexWrap: 'wrap',
    gap: 'var(--space-8)',
    paddingBlockStart: 'var(--space-10)'
  },
  // Equal halves while both labels fit on one line, one per line when they don't.
  action: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    width: 'auto',
    minWidth: 'fit-content',
    maxWidth: '100%'
  }
});
