import * as stylex from '@stylexjs/stylex';

// Frame DTXlk: surface, 28px top corners, hairline border, 40x4 grabber, 20px rhythm.
export const styles = stylex.create({
  scrim: { position: 'fixed', inset: 0, zIndex: 20, backgroundColor: 'var(--color-scrim)' },
  viewport: {
    position: 'fixed',
    inset: 0,
    zIndex: 21,
    display: 'grid',
    placeItems: 'end center'
  },
  sheet: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-20)',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 11)',
    maxHeight: '100dvh',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    overflowWrap: 'anywhere',
    paddingBlockStart: 'var(--space-10)',
    paddingBlockEnd: 'calc(var(--space-24) + env(safe-area-inset-bottom, 0px))',
    paddingInline: 'var(--space-20)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    borderStartStartRadius: 'var(--radius-28)',
    borderStartEndRadius: 'var(--radius-28)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)'
  },
  grabber: {
    flexShrink: 0,
    alignSelf: 'center',
    width: 'var(--space-40)',
    height: 'var(--space-4)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-hairline)'
  },
  head: { display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' },
  title: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-22)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  description: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)'
  },
  content: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  actions: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)' }
});
