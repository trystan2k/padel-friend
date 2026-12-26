import * as stylex from '@stylexjs/stylex';

export const greetingStyles = stylex.create({
  root: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 'var(--space-12)',
    minWidth: 0
  },
  text: { display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', maxWidth: '100%' },
  date: {
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)',
    color: 'var(--color-muted)'
  },
  title: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    overflowWrap: 'anywhere'
  }
});
