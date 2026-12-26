import * as stylex from '@stylexjs/stylex';

// Frames ZCoJN, iMmhW, w0NGot and kLaMz: the court panel (Match hero o6etVb without its summary)
// and the Pairs card (EzZsJ).
export const matchPairsStyles = stylex.create({
  section: { display: 'flex', flexDirection: 'column', gap: 'var(--space-14)', minWidth: 0 },
  court: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-16)',
    paddingBlock: 'var(--space-20)',
    paddingInline: 'var(--space-24)',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-green-deep)',
    color: 'var(--color-on-hero)'
  },
  courtHead: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-8)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  courtTitle: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  courtPlaces: { color: 'var(--color-hero-accent)' },
  cardText: { display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' },
  cardTitle: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  cardBody: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)'
  },
  cardAction: { width: '100%' },
  // Keeps the live region mounted without taking a gap while it is empty.
  feedback: {
    display: 'block',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)',
    ':empty': { position: 'absolute' }
  },
  options: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)' }
});
