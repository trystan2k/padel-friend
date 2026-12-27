import * as stylex from '@stylexjs/stylex';

// Frame kiJQa: 28px extrabold title over 16px muted body, 8px apart.
export const styles = stylex.create({
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-8)',
    minWidth: 0,
    overflowWrap: 'anywhere',
    fontFamily: 'var(--font-family-body)'
  },
  title: {
    margin: 0,
    color: 'var(--color-text)',
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    // Focused from code only, like the `TopBar` heading.
    outline: 'none'
  },
  body: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-16)',
    lineHeight: 'var(--font-line-height-body)'
  }
});
