import * as stylex from '@stylexjs/stylex';

// Frame h4lZoj: an optional 132px photo over the venue's name, address and directions button.
export const venueCardStyles = stylex.create({
  card: {
    gap: 0,
    padding: 0,
    overflow: 'clip',
    fontFamily: 'var(--font-family-body)'
  },
  photo: { display: 'block', width: '100%', height: '132px', objectFit: 'cover' },
  details: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-12)',
    paddingBlock: 'var(--space-14)',
    paddingInline: 'var(--space-16)'
  },
  text: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    flex: 1,
    minWidth: 0,
    overflowWrap: 'anywhere'
  },
  name: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  address: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  }
});
