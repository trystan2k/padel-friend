import * as stylex from '@stylexjs/stylex';

export const inboxStyles = stylex.create({
  section: { display: 'grid', gap: 'var(--space-12)', width: '100%' },
  title: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-22)',
    fontWeight: 'var(--font-weight-bold)'
  },
  body: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  notice: { margin: 0, color: 'var(--color-muted)', fontSize: 'var(--font-size-14)' }
});
