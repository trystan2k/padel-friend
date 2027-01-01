import * as stylex from '@stylexjs/stylex';

// Frame jmwa5: placeholders in the shape of an open request card.
export const placeRequestStateStyles = stylex.create({
  status: {
    display: 'block',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  list: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)' },
  row: { display: 'flex', gap: 'var(--space-8)' },
  head: { alignItems: 'center', gap: 'var(--space-12)' },
  text: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-8)',
    flex: '1 1 0',
    minWidth: 0
  },
  bar: {
    display: 'block',
    borderRadius: 'var(--radius-8)',
    backgroundColor: 'var(--color-surface-2)'
  },
  avatar: {
    width: 'calc(var(--space-40) + var(--space-4))',
    height: 'calc(var(--space-40) + var(--space-4))',
    flexShrink: 0,
    borderRadius: 'var(--radius-full)'
  },
  name: { width: '70%', height: 'var(--space-18)' },
  note: { width: '90%', height: 'var(--space-14)' },
  level: {
    width: 'calc(var(--space-40) + var(--space-4))',
    height: 'var(--font-size-22)',
    flexShrink: 0
  },
  fit: { height: 'var(--space-18)' },
  action: {
    flex: '1 1 0',
    height: 'calc(var(--space-40) + var(--space-8))',
    borderRadius: 'var(--radius-14)'
  }
});
