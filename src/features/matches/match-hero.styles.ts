import * as stylex from '@stylexjs/stylex';

// Frame o6etVb: green-deep card, radius 20, padding 20/24. Hero tokens, so both themes match.
// Text so large that the card holds only a few characters a line.
const LARGE_TEXT = '@container (max-width: 10em)';

const text = {
  margin: 0,
  minWidth: 0,
  // Wraps between words and elements; a word is split only when the card cannot hold it.
  overflowWrap: 'break-word'
} as const;

export const matchHeroStyles = stylex.create({
  hero: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-16)',
    minWidth: 0,
    paddingBlock: 'var(--space-20)',
    paddingInline: 'var(--space-24)',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-green-deep)',
    color: 'var(--color-on-hero)',
    fontFamily: 'var(--font-family-body)'
  },
  summary: {
    // The query's `em` follows the text size, not only the width.
    containerType: 'inline-size',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-6)',
    fontSize: 'var(--font-size-15)'
  },
  line: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-8)'
  },
  date: {
    ...text,
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  // The theme's focus colour is too dark on this surface.
  heading: {
    ...text,
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-6)',
    fontFamily: 'var(--font-family-body)',
    fontWeight: 'var(--font-weight-extrabold)',
    ':focus-visible': {
      outline: 'var(--focus-width) solid var(--color-lime)',
      outlineOffset: 'var(--focus-offset)'
    }
  },
  // A smaller step under enlarged text, so neither the time nor a venue's word breaks.
  time: {
    fontSize: { default: 'var(--font-size-52)', [LARGE_TEXT]: 'var(--font-size-28)' },
    lineHeight: 'var(--font-line-height-tight)'
  },
  venue: {
    fontSize: { default: 'var(--font-size-22)', [LARGE_TEXT]: 'var(--font-size-18)' },
    lineHeight: 'var(--font-line-height-snug)'
  },
  details: {
    ...text,
    color: 'var(--color-hero-copy)',
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)'
  },
  groupTitle: {
    ...text,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  places: {
    ...text,
    color: 'var(--color-hero-accent)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  }
});
