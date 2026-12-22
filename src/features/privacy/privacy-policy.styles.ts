import * as stylex from '@stylexjs/stylex';

// Frame QqUGZ (light/dark via theme): the shared brand header, then a 4/24/32 inset column with
// 24px between the heading block and sections.
export const styles = stylex.create({
  page: {
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    minHeight: '100dvh',
    width: '100%'
  },
  column: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto'
  },
  main: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-24)',
    paddingTop: 'var(--space-4)',
    paddingBottom: 'max(var(--space-32), env(safe-area-inset-bottom, 0px))',
    paddingLeft: 'max(var(--space-24), env(safe-area-inset-left, 0px))',
    paddingRight: 'max(var(--space-24), env(safe-area-inset-right, 0px))'
  },
  heading: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)' },
  back: { alignSelf: 'flex-start', gap: 'var(--space-6)' },
  backIcon: { width: 'var(--space-16)', height: 'var(--space-16)', flexShrink: 0 },
  title: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    overflowWrap: 'anywhere'
  },
  updated: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  section: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)' },
  sectionTitle: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  paragraph: {
    margin: 0,
    fontSize: 'var(--font-size-16)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere'
  },
  list: {
    margin: 0,
    padding: 0,
    listStyle: 'none',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-8)'
  },
  item: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    columnGap: 'var(--space-8)',
    fontSize: 'var(--font-size-16)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere',
    '::before': {
      content: '"•"',
      color: 'var(--color-green)',
      fontWeight: 'var(--font-weight-bold)'
    }
  },
  email: { alignSelf: 'flex-start', maxWidth: '100%', overflowWrap: 'anywhere' }
});
