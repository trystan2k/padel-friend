import * as stylex from '@stylexjs/stylex';

// Match history and the match report. Tokens only; every outcome carries text, never colour alone.
export const historyStyles = stylex.create({
  // One month of history: its heading and list card (frame w25dY).
  month: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)' },
  // The sections of "More details" on the report (frame Dqhpx).
  details: { display: 'flex', flexDirection: 'column', gap: 'var(--space-24)', minWidth: 0 },
  copy: {
    margin: 0,
    fontSize: 'var(--font-size-15)',
    color: 'var(--color-muted)',
    overflowWrap: 'anywhere'
  },
  teamLabel: {
    margin: 0,
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)'
  },
  playerName: {
    margin: 0,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 'var(--space-6)',
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)'
  }
});
