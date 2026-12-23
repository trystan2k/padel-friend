import * as stylex from '@stylexjs/stylex';

// Community statistics and the shared filter bar. Tokens only; every control keeps the 44px floor
// and grids are fluid so translated labels wrap instead of overflowing.
const TOUCH = 'calc(var(--space-40) + var(--space-4))';
const CONTROL = 'calc(var(--space-40) + var(--space-8))';
const focusRing = {
  outline: 'var(--border-width-lg) solid var(--color-green)',
  outlineOffset: 'var(--space-2)'
};

export const communityStyles = stylex.create({
  // The page gutter is 20px; the shared top bar brings its own 8px inset, so it bleeds to the edges.
  bar: {
    marginInline: 'calc(-1 * var(--space-20))',
    marginBlockEnd: 'calc(var(--space-4) - var(--space-14))'
  },
  // Scope chips (o9iaC1) with the jump to the real filter form that keeps the URL state actionable.
  chipRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 'var(--space-12)',
    rowGap: 'var(--space-4)',
    minWidth: 0
  },
  form: { display: 'grid', gap: 'var(--space-10)', minWidth: 0 },
  fields: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))',
    gap: 'var(--space-8)',
    minWidth: 0
  },
  field: { display: 'grid', gap: 'var(--space-4)', minWidth: 0 },
  label: {
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  select: {
    boxSizing: 'border-box',
    width: '100%',
    minHeight: CONTROL,
    paddingInline: 'var(--space-14)',
    backgroundColor: 'var(--color-surface)',
    borderWidth: 'var(--border-width-md)',
    borderStyle: 'solid',
    borderColor: 'var(--color-line)',
    borderRadius: 'var(--radius-14)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    ':focus-visible': focusRing
  },
  fieldset: {
    display: 'grid',
    gap: 'var(--space-4)',
    margin: 0,
    padding: 0,
    borderWidth: 0,
    borderStyle: 'none',
    minWidth: 0
  },
  legend: {
    padding: 0,
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  radios: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-8)' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-8)' },
  scroll: {
    overflowX: 'auto',
    maxWidth: '100%'
  },
  names: { margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 'var(--space-2)' },
  nameLink: {
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: TOUCH,
    minWidth: TOUCH,
    fontSize: 'var(--font-size-14)',
    overflowWrap: 'anywhere',
    color: 'var(--color-text)',
    textDecoration: 'underline',
    ':focus-visible': focusRing
  }
});
