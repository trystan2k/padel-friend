import * as stylex from '@stylexjs/stylex';

// Frames H6VcqC (reason chips) and CWJkF (decision cards).
export const matchResultDisputeStyles = stylex.create({
  reasons: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-8)', minWidth: 0 },
  decisions: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  error: {
    margin: 0,
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    color: 'var(--color-red)'
  }
});
