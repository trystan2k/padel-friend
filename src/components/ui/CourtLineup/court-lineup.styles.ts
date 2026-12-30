import * as stylex from '@stylexjs/stylex';

// Frames oJdvY and IJ3iT. A 2:1 box; the service lines sit 6.95 m from the net on a 20 m court
// (15.25% and 84.75%) and the centre line runs between them. Hero tokens, so both themes match.
export const styles = stylex.create({
  root: { position: 'relative', width: '100%' },
  // The ratio is a minimum: enlarged text grows the court instead of spilling over it.
  court: {
    position: 'relative',
    display: 'grid',
    gridTemplateColumns: '15.25% 34.75% 34.75% 15.25%',
    aspectRatio: '2 / 1',
    width: '100%'
  },
  floor: {
    position: 'absolute',
    inset: 0,
    borderRadius: 'var(--radius-8)',
    backgroundColor: 'var(--color-hero-muted)',
    opacity: 0.12
  },
  wall: {
    position: 'absolute',
    inset: 0,
    borderWidth: 'var(--border-width-md)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hero-muted)',
    borderRadius: 'var(--radius-8)',
    opacity: 0.6
  },
  line: { position: 'absolute', backgroundColor: 'var(--color-hero-muted)', opacity: 0.45 },
  serviceLeft: { insetBlock: 'var(--space-1)', left: '15.25%', width: 'var(--space-1)' },
  serviceRight: { insetBlock: 'var(--space-1)', left: '84.75%', width: 'var(--space-1)' },
  centreLine: { top: '50%', left: '15.25%', right: '15.25%', height: 'var(--space-1)' },
  net: {
    position: 'absolute',
    insetBlock: 0,
    left: 'calc(50% - var(--space-1))',
    width: 'var(--space-2)',
    backgroundColor: 'var(--color-on-hero)'
  },
  half: {
    position: 'relative',
    display: 'grid',
    gridTemplateRows: '1fr 1fr',
    gridRow: 1,
    minWidth: 0
  },
  leftHalf: { gridColumn: 2 },
  rightHalf: { gridColumn: 3 },
  // The extra end padding centres the player where the frame draws it, about 6px into the service
  // box; the start padding keeps the avatar off the lines when a narrow court has no room to spare.
  player: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 'var(--space-2)',
    minWidth: 0,
    paddingBlockStart: 'var(--space-4)',
    paddingBlockEnd: 'var(--space-6)',
    paddingInline: 'var(--space-2)',
    color: 'var(--color-hero-copy)'
  },
  selfPlayer: { color: 'var(--color-on-hero)' },
  // With no room for both, the level moves under the name.
  label: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    maxWidth: '100%',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  name: {
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  // "Your place" is the point of the drawing: it wraps instead of being cut.
  claimName: { whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'center' },
  // The level survives a long name.
  level: { flexShrink: 0, whiteSpace: 'pre' },
  visuallyHidden: {
    position: 'absolute',
    width: 'var(--space-1)',
    height: 'var(--space-1)',
    margin: 0,
    padding: 0,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap'
  }
});
