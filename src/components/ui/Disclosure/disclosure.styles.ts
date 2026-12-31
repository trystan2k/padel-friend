import * as stylex from '@stylexjs/stylex';

const REDUCED = '@media (prefers-reduced-motion: reduce)';

export const styles = stylex.create({
  trigger: {
    boxSizing: 'border-box',
    width: '100%',
    backgroundColor: 'transparent',
    color: 'inherit',
    fontFamily: 'inherit',
    textAlign: 'start',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-12)',
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    paddingBlock: 0,
    paddingInline: 'var(--space-12)',
    borderRadius: 'var(--radius-10)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-line)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  title: { minWidth: 0, overflowWrap: 'anywhere' },
  chevron: {
    flexShrink: 0,
    width: 'var(--space-20)',
    height: 'var(--space-20)',
    transitionProperty: 'transform',
    transitionDuration: { default: '150ms', [REDUCED]: '0s' }
  },
  chevronOpen: { transform: 'rotate(180deg)' },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    minWidth: 0,
    paddingBlockStart: 'var(--space-12)'
  }
});
