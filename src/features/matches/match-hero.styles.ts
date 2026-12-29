import * as stylex from '@stylexjs/stylex';

// Frame o6etVb: green-deep card, radius 20, padding 20/24. Hero tokens, so both themes match.
const text = {
  margin: 0,
  minWidth: 0,
  overflowWrap: 'anywhere'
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
  summary: { display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' },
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
  time: { fontSize: 'var(--font-size-52)', lineHeight: 'var(--font-line-height-tight)' },
  venue: { fontSize: 'var(--font-size-22)', lineHeight: 'var(--font-line-height-snug)' },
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
