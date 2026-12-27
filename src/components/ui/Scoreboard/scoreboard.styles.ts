import * as stylex from '@stylexjs/stylex';

// Frame Gq9hw: green-deep card with hero tokens, so both themes match.
export const styles = stylex.create({
  card: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-16)',
    minWidth: 0,
    padding: 'var(--space-20)',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-green-deep)',
    color: 'var(--color-on-hero)',
    fontFamily: 'var(--font-family-body)',
    overflowWrap: 'anywhere'
  },
  heading: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 'var(--space-12)'
  },
  match: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'calc(var(--space-40) * 4)',
    minWidth: 0
  },
  name: {
    margin: 0,
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  place: {
    margin: 0,
    color: 'var(--color-hero-copy)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  table: { width: '100%', borderCollapse: 'collapse' },
  // Takes what the three set columns leave.
  pairColumn: { width: '100%', padding: 0, textAlign: 'start' },
  setColumn: {
    boxSizing: 'content-box',
    width: 'calc(var(--space-24) + var(--space-4))',
    minWidth: 'calc(var(--space-24) + var(--space-4))',
    paddingBlock: 0,
    paddingInlineStart: 'var(--space-8)',
    paddingInlineEnd: 0,
    textAlign: 'center'
  },
  setHeading: {
    color: 'var(--color-hero-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  firstRow: { paddingBlock: 'var(--space-12)' },
  // The net between the pairs.
  secondRow: {
    paddingBlockStart: 'var(--space-12)',
    paddingBlockEnd: 0,
    borderBlockStartWidth: 'var(--border-width-sm)',
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: 'var(--color-hero-muted)'
  },
  // Names drop under the avatars when the column is too narrow for both.
  pair: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-12)' },
  avatars: { display: 'flex', gap: 'var(--space-4)' },
  names: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'calc(var(--space-40) * 2)',
    minWidth: 0,
    color: 'var(--color-hero-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  lit: { color: 'var(--color-on-hero)', fontWeight: 'var(--font-weight-bold)' },
  games: {
    color: 'var(--color-hero-muted)',
    fontSize: 'var(--font-size-28)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  won: { color: 'var(--color-lime)' }
});
