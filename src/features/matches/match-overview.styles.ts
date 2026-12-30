import * as stylex from '@stylexjs/stylex';

// Match detail frames: a section header over its list card.
export const matchOverviewStyles = stylex.create({
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    minWidth: 0
  }
});
