import * as stylex from '@stylexjs/stylex';

const railLeft = 'max(var(--space-24), env(safe-area-inset-left, 0px))';
const railRight = 'max(var(--space-24), env(safe-area-inset-right, 0px))';

export const styles = stylex.create({
  page: {
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    minHeight: '100dvh',
    width: '100%'
  },
  // Header, main and footer content share one centred column; the footer surface spans the page.
  column: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto'
  },
  main: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-32)',
    paddingTop: 'var(--space-20)',
    paddingBottom: 'var(--space-32)',
    paddingLeft: railLeft,
    paddingRight: railRight
  },
  hero: { display: 'flex', flexDirection: 'column', gap: 'var(--space-14)' },
  title: {
    margin: 0,
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-tight)',
    overflowWrap: 'break-word'
  },
  description: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-16)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'break-word'
  },
  actions: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    paddingTop: 'var(--space-10)'
  },
  signedInNote: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  features: { display: 'flex', flexDirection: 'column', gap: 'var(--space-14)' },
  sectionTitle: {
    margin: 0,
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  featureList: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)'
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 'var(--space-14)',
    // Pencil strokes are not included in auto-layout padding.
    padding: 'calc(var(--space-16) - var(--border-width-sm))'
  },
  featureGlyph: { color: 'var(--color-green)' },
  cardCopy: { display: 'grid', gap: 'var(--space-4)', minWidth: 0 },
  cardTitle: {
    margin: 0,
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)',
    overflowWrap: 'break-word'
  },
  body: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'break-word'
  },
  footer: {
    backgroundColor: 'var(--color-surface)',
    borderTop: 'var(--border-width-sm) solid var(--color-hairline)'
  },
  footerContent: {
    display: 'grid',
    gap: 'var(--space-16)',
    // Pencil strokes are not included in auto-layout padding.
    paddingTop: 'calc(var(--space-24) - var(--border-width-sm))',
    paddingBottom: 'max(var(--space-32), env(safe-area-inset-bottom, 0px))',
    paddingLeft: railLeft,
    paddingRight: railRight
  },
  footerLinks: { display: 'grid', justifyItems: 'start', gap: 'var(--space-4)' },
  contact: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: 'var(--space-8)',
    minWidth: 0
  },
  contactLabel: {
    margin: 0,
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)'
  },
  contactLink: { overflowWrap: 'anywhere', maxWidth: '100%' },
  operator: { display: 'grid', gap: 'var(--space-6)' }
});
