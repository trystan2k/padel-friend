import * as stylex from '@stylexjs/stylex';

// Where the tag on the net has no room beside the wins.
const NARROW = '@container (max-width: 299px)';

// Frame hylRj: what differs from the CourtLineup drawing it builds on. A 310 × 172 court with its
// service lines 36px from the ends at that width, no centre line, and the draws on a tag on the net.
export const styles = stylex.create({
  // The ratio is a minimum, as on the line-up.
  court: {
    containerType: 'inline-size',
    gridTemplateColumns: '11.6% 38.4% 38.4% 11.6%',
    aspectRatio: '310 / 172'
  },
  serviceLeft: { left: '11.6%' },
  serviceRight: { left: '88.1%' },
  side: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 'var(--space-2)',
    gridRow: 1,
    minWidth: 0,
    paddingInline: 'var(--space-2)',
    color: 'var(--color-on-hero)'
  },
  leftSide: { gridColumn: 2 },
  rightSide: { gridColumn: 3 },
  wins: {
    fontSize: 'var(--font-size-52)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-tight)'
  },
  highlight: { color: 'var(--color-lime)' },
  name: { fontSize: 'var(--font-size-14)' },
  drawsRow: {
    position: { default: 'absolute', [NARROW]: 'relative' },
    inset: 0,
    display: 'grid',
    placeItems: 'center'
  },
  // Under the names, still on the net.
  drawsBelow: {
    position: 'relative',
    gridColumn: '1 / -1',
    gridRow: 2,
    paddingBlockEnd: 'var(--space-8)'
  },
  drawsNarrow: {
    gridColumn: { default: null, [NARROW]: '1 / -1' },
    gridRow: { default: null, [NARROW]: 2 },
    paddingBlockEnd: { default: 0, [NARROW]: 'var(--space-8)' }
  },
  draws: {
    boxSizing: 'border-box',
    paddingBlock: 'var(--space-4)',
    paddingInline: 'var(--space-10)',
    borderWidth: 'var(--border-width-md)',
    borderStyle: 'solid',
    borderColor: 'var(--color-on-hero)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-green-deep)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    textAlign: 'center'
  }
});
