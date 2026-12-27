import * as stylex from '@stylexjs/stylex';

// Frame HrGs7: xl tile, heading and optional pill, 16px apart.
export const styles = stylex.create({
  root: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 'var(--space-16)',
    minWidth: 0
  },
  heading: { alignSelf: 'stretch' }
});
