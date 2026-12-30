import * as stylex from '@stylexjs/stylex';

// Frame EzZsJ: a Card with title and body beside the court or tile, then an optional button.
export const placeCardStyles = stylex.create({
  card: { position: 'relative', fontFamily: 'var(--font-family-body)' },
  // A `sm` button hugs its label; here it spans the card.
  action: { width: '100%' },
  summary: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 'var(--space-12)' },
  // Narrower than this, the court or tile drops below the text.
  text: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-4)',
    flex: '1 1 8em',
    minWidth: 0,
    overflowWrap: 'anywhere'
  },
  title: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  body: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)'
  }
});
