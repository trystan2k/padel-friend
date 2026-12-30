import * as stylex from '@stylexjs/stylex';

// Frame uP7tg: optional queue position, 36px avatar, name over note, level at the end; 52px minimum.
export const styles = stylex.create({
  row: {
    boxSizing: 'border-box',
    position: 'relative',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 'var(--space-12)',
    width: '100%',
    minHeight: 'calc(var(--space-40) + var(--space-12))',
    paddingBlock: 'var(--space-8)',
    paddingInline: 'var(--space-16)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  highlighted: { backgroundColor: 'var(--color-green-soft)' },
  position: {
    minWidth: 'var(--space-14)',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    textAlign: 'center'
  },
  // A narrow row keeps room for the name; the level and action drop below it first.
  text: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    flex: '1 1 6em',
    minWidth: 0,
    overflowWrap: 'anywhere'
  },
  name: { fontSize: 'var(--font-size-16)', fontWeight: 'var(--font-weight-semibold)' },
  freeName: { color: 'var(--color-muted)' },
  note: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-regular)'
  },
  end: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 'var(--space-12)',
    minWidth: 0,
    maxWidth: '100%',
    marginInlineStart: 'auto'
  },
  level: { fontSize: 'var(--font-size-16)', fontWeight: 'var(--font-weight-bold)' }
});
