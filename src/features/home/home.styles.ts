import * as stylex from '@stylexjs/stylex';

const onGreenRing = {
  outline: 'var(--border-width-lg) solid var(--color-on-green)',
  outlineOffset: 'var(--space-2)'
};

export const homeStyles = stylex.create({
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-18)',
    width: '100%',
    boxSizing: 'border-box',
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto',
    paddingBlock: 'var(--space-18)',
    paddingInline: 'var(--space-20)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)'
  },
  headerRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-8)'
  },
  bellSlot: { display: 'flex', flexShrink: 0, marginInlineStart: 'auto' },
  greeting: { display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', minWidth: 0 },
  date: { margin: 0, fontSize: 'var(--font-size-15)', color: 'var(--color-muted)' },
  greetingTitle: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'calc(var(--font-size-28) + var(--space-2))',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)',
    overflowWrap: 'anywhere'
  },
  levelTop: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 'var(--space-12)'
  },
  levelMain: { display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', minWidth: 0 },
  levelLabel: {
    margin: 0,
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)',
    color: 'var(--color-muted)'
  },
  levelValue: {
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-52)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  ballBar: {
    width: 'calc(var(--space-40) + var(--space-20) + var(--space-12))',
    height: 'var(--space-6)',
    borderRadius: 'var(--space-3)',
    backgroundColor: 'var(--color-lime)'
  },
  rank: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    flexShrink: 0
  },
  rankPosition: {
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  rankTotal: { fontSize: 'var(--font-size-14)', color: 'var(--color-muted)' },
  reliability: {
    margin: 0,
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)'
  },
  meter: {
    display: 'block',
    width: '100%',
    height: 'var(--space-8)',
    borderWidth: 0,
    borderStyle: 'none',
    borderRadius: 'var(--space-4)',
    backgroundColor: 'var(--color-surface-2)',
    appearance: 'none',
    overflow: 'hidden',
    '::-webkit-meter-bar': {
      height: 'var(--space-8)',
      borderWidth: 0,
      borderStyle: 'none',
      borderRadius: 'var(--space-4)',
      backgroundColor: 'var(--color-surface-2)',
      backgroundImage: 'none'
    },
    '::-webkit-meter-optimum-value': {
      borderRadius: 'var(--space-4)',
      backgroundColor: 'var(--color-green)',
      backgroundImage: 'none'
    },
    '::-moz-meter-bar': {
      borderRadius: 'var(--space-4)',
      backgroundColor: 'var(--color-green)',
      backgroundImage: 'none'
    }
  },
  statsLink: { alignSelf: 'flex-start' },
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-10)',
    scrollMarginBlockStart: 'var(--space-12)'
  },
  sectionHeading: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-6)'
  },
  sectionTitle: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  nextCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-10)',
    padding: 'var(--space-18)',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-green)',
    color: 'var(--color-on-green)',
    overflowWrap: 'anywhere'
  },
  nextTop: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-8)'
  },
  nextTime: { margin: 0, fontSize: 'var(--font-size-15)', fontWeight: 'var(--font-weight-bold)' },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 'var(--space-4)',
    paddingBlock: 'var(--space-4)',
    paddingInline: 'var(--space-10)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-lime)',
    color: 'var(--color-green-deep)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-bold)'
  },
  nextVenue: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-22)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  nextMeta: { margin: 0, fontSize: 'var(--font-size-15)' },
  openButton: { marginBlockStart: 'var(--space-6)', ':focus-visible': onGreenRing },
  attention: {
    display: 'flex',
    flexDirection: 'column',
    margin: 0,
    padding: 0,
    listStyle: 'none',
    borderRadius: 'var(--radius-18)',
    backgroundColor: 'var(--color-surface)',
    overflow: 'hidden'
  },
  attentionItem: {
    ':not(:first-child)': {
      borderBlockStartWidth: 'var(--border-width-sm)',
      borderBlockStartStyle: 'solid',
      borderBlockStartColor: 'var(--color-hairline)'
    }
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-8)',
    margin: 0,
    padding: 0,
    listStyle: 'none'
  },
  card: { gap: 'var(--space-6)', overflowWrap: 'anywhere' },
  levelCard: { gap: 'var(--space-14)' },
  cardTitle: {
    margin: 0,
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  meta: { margin: 0, fontSize: 'var(--font-size-12)', color: 'var(--color-muted)' },
  body: { margin: 0, fontSize: 'var(--font-size-14)' },
  rankRow: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: 'var(--space-8)',
    padding: 'var(--space-6) var(--space-10)',
    borderRadius: 'var(--radius-8)'
  },
  rankSelf: {
    backgroundColor: 'var(--color-green-soft)',
    fontWeight: 'var(--font-weight-semibold)'
  }
});
