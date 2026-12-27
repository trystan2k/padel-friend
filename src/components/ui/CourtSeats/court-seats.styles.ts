import * as stylex from '@stylexjs/stylex';

// Frame vz3pj: the 88 × 56 court of `CourtLineup` with four 14px seats. Hero tokens, so both themes
// match.
const seat = 'var(--space-14)';

export const styles = stylex.create({
  court: {
    position: 'relative',
    display: 'block',
    flexShrink: 0,
    width: 'calc(var(--space-40) + var(--space-40) + var(--space-8))',
    height: 'calc(var(--space-40) + var(--space-16))',
    overflow: 'hidden',
    borderRadius: 'var(--radius-8)',
    backgroundColor: 'var(--color-green-deep)'
  },
  wall: { borderWidth: 'var(--border-width-sm)' },
  seat: {
    boxSizing: 'border-box',
    position: 'absolute',
    width: seat,
    height: seat,
    borderRadius: 'var(--radius-full)'
  },
  left: { left: 'calc(var(--space-20) + var(--space-2))' },
  right: { left: 'calc(var(--space-40) + var(--space-12))' },
  top: { top: 'var(--space-10)' },
  bottom: { top: 'var(--space-32)' },
  taken: { backgroundColor: 'var(--color-hero-avatar)' },
  self: { backgroundColor: 'var(--color-lime)' },
  free: {
    borderWidth: 'var(--border-width-md)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hero-copy)',
    backgroundColor: 'var(--color-green-deep)'
  }
});
