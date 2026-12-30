import * as stylex from '@stylexjs/stylex';

const md = 'calc(var(--space-20) + var(--space-16))';
const lg = 'calc(var(--space-40) + var(--space-4))';

// Frame h5f0ON: round initials, 36px or 44px; the circle grows when the text is enlarged.
export const styles = stylex.create({
  avatar: {
    boxSizing: 'border-box',
    display: 'inline-flex',
    flexShrink: 0,
    // Still applies beside fit-content: without it, enlarged initials make an oval.
    aspectRatio: '1',
    paddingInline: 'var(--space-2)',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'var(--radius-full)',
    fontFamily: 'var(--font-family-body)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    whiteSpace: 'nowrap'
  },
  md: {
    minWidth: md,
    minHeight: md,
    width: 'fit-content',
    height: 'fit-content',
    fontSize: 'var(--font-size-14)'
  },
  lg: {
    minWidth: lg,
    minHeight: lg,
    width: 'fit-content',
    height: 'fit-content',
    fontSize: 'var(--font-size-16)'
  },
  player: { backgroundColor: 'var(--color-green-soft)', color: 'var(--color-green-ink)' },
  self: { backgroundColor: 'var(--color-lime)', color: 'var(--color-green-deep)' },
  court: { backgroundColor: 'var(--color-hero-avatar)', color: 'var(--color-green-deep)' },
  open: {
    borderWidth: 'var(--border-width-md)',
    borderStyle: 'dashed',
    borderColor: 'var(--color-hero-muted)',
    backgroundColor: 'var(--color-green-deep)',
    color: 'var(--color-hero-copy)'
  },
  claim: {
    borderWidth: 'var(--border-width-lg)',
    borderStyle: 'dashed',
    borderColor: 'var(--color-lime)',
    backgroundColor: 'var(--color-green-deep)',
    color: 'var(--color-lime)'
  },
  icon: { width: 'var(--space-18)', height: 'var(--space-18)' }
});
