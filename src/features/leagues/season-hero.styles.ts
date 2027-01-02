import * as stylex from '@stylexjs/stylex';

// Frame cvn5j: name and status, the place, then the season bar with its ends and one button.
export const styles = stylex.create({
  leagueRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-12)'
  },
  name: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'calc(var(--space-40) * 3)',
    minWidth: 0,
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-22)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  season: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)' },
  bar: {
    display: 'flex',
    height: 'var(--space-10)',
    overflow: 'hidden',
    borderRadius: 'var(--radius-full)'
  },
  played: (width: string) => ({ width, backgroundColor: 'var(--color-lime)' }),
  remaining: { flex: 1, backgroundColor: 'var(--color-hero-muted)', opacity: 0.3 },
  ends: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 'var(--space-8)',
    color: 'var(--color-hero-copy)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  // Both dates take an equal share of the free space, so the time left is centred between them.
  start: { flexGrow: 1 },
  end: { flexGrow: 1, textAlign: 'end' },
  left: { color: 'var(--color-on-hero)', fontWeight: 'var(--font-weight-bold)' },
  // When the three do not fit: the dates keep the first line and this one takes the next.
  ownLine: { order: 1, flexBasis: '100%', textAlign: 'center' }
});
