import * as stylex from '@stylexjs/stylex';

// Match history and the match report. Tokens only; every outcome carries text, never colour alone.
export const historyStyles = stylex.create({
  // One month of history: its heading and list card (frame w25dY).
  month: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)' },
  // A card of "More details" on the report.
  block: { display: 'grid', gap: 'var(--space-8)', minWidth: 0 },
  copy: {
    margin: 0,
    fontSize: 'var(--font-size-14)',
    color: 'var(--color-muted)',
    overflowWrap: 'anywhere'
  },
  facts: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, auto) minmax(0, 1fr)',
    columnGap: 'var(--space-8)',
    rowGap: 'var(--space-6)',
    margin: 0,
    fontSize: 'var(--font-size-14)'
  },
  factLabel: { margin: 0, color: 'var(--color-muted)' },
  factValue: { margin: 0, fontWeight: 'var(--font-weight-semibold)', overflowWrap: 'anywhere' },
  team: { display: 'grid', gap: 'var(--space-6)', minWidth: 0 },
  teamLabel: {
    margin: 0,
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-bold)',
    color: 'var(--color-green)'
  },
  player: {
    display: 'grid',
    gap: 'var(--space-3)',
    minWidth: 0,
    padding: 'var(--space-10)',
    borderRadius: 'var(--radius-12)',
    backgroundColor: 'var(--color-surface-2)'
  },
  playerName: {
    margin: 0,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 'var(--space-6)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)'
  },
  timeline: {
    display: 'grid',
    gap: 'var(--space-6)',
    margin: 0,
    paddingInlineStart: 'var(--space-12)'
  }
});
