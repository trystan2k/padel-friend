import * as stylex from '@stylexjs/stylex';

export const styles = stylex.create({
  // Takes the spare height, so the footer band sits at the bottom of tall viewports.
  main: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-32)',
    paddingTop: 'var(--space-20)',
    paddingBottom: 'var(--space-32)'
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
    borderTopWidth: 'var(--border-width-sm)',
    borderTopStyle: 'solid',
    borderTopColor: 'var(--color-hairline)'
  },
  footerContent: {
    display: 'grid',
    gap: 'var(--space-16)',
    // Pencil strokes are not included in auto-layout padding.
    paddingTop: 'calc(var(--space-24) - var(--border-width-sm))',
    paddingBottom: 'max(var(--space-32), env(safe-area-inset-bottom, 0px))'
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
