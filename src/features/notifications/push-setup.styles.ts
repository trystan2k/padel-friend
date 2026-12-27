import * as stylex from '@stylexjs/stylex';

// Frames nRn4M, g6Jo2, i4Ozo, HLoZj and hHbAl: 8/20/24 content inset, 20px between blocks. The
// preview card (aX2J7) is dark green in both themes.
export const setupStyles = stylex.create({
  page: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 12)',
    minHeight: '100dvh',
    marginInline: 'auto',
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)'
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-20)',
    minWidth: 0,
    paddingBlockStart: 'var(--space-8)',
    paddingBlockEnd: 'var(--space-24)',
    paddingInline: 'var(--space-20)',
    overflowWrap: 'anywhere'
  },
  preview: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-8)',
    padding: 'var(--space-16)',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-green-deep)',
    textAlign: 'center'
  },
  time: {
    margin: 0,
    color: 'var(--color-on-hero)',
    // The sample clock must not break between its digits at 200% text.
    fontSize: {
      default: 'var(--font-size-52)',
      '@media (max-width: 240px)': 'var(--font-size-28)'
    },
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-tight)'
  },
  date: {
    margin: 0,
    color: 'var(--color-hero-copy)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  push: { textAlign: 'start' }
});
