import * as stylex from '@stylexjs/stylex';

// The dark card of frames LF907, cvn5j and DqWxH: green-deep in both themes, radius 20, padding and
// gap 16/20, with a 52px figure, a 16px label and a 14px detail.
export const styles = stylex.create({
  card: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-16)',
    minWidth: 0,
    margin: 0,
    padding: 'var(--space-20)',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-green-deep)',
    color: 'var(--color-on-hero)',
    fontFamily: 'var(--font-family-body)',
    overflowWrap: 'anywhere'
  },
  heading: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: 'var(--space-12)'
  },
  figure: {
    minWidth: 0,
    color: 'var(--color-lime)',
    fontSize: 'var(--font-size-52)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-tight)'
  },
  text: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'calc(var(--space-40) * 3)',
    minWidth: 0,
    paddingBlockEnd: 'var(--space-8)'
  },
  label: {
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  detail: {
    color: 'var(--color-hero-copy)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-regular)',
    lineHeight: 'var(--font-line-height-comfortable)'
  }
});
