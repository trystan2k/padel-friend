import * as stylex from '@stylexjs/stylex';

// Frames iyZrO, MrHkt, yhbXD, ah9u1 and OHUaT: 24px between blocks, 20px at the sides, and the
// actions at the foot of the screen.
export const styles = stylex.create({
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
  status: { display: 'flex', flexDirection: 'column', paddingInline: 'var(--space-20)' },
  content: {
    boxSizing: 'border-box',
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    gap: 'var(--space-24)',
    minWidth: 0,
    paddingBlockStart: 'var(--space-8)',
    paddingBlockEnd: 'var(--space-24)',
    paddingInline: 'var(--space-20)'
  },
  group: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  pills: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-8)' },
  alert: {
    margin: 0,
    color: 'var(--color-red)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)'
  }
});
