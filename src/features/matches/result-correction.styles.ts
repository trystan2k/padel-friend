import * as stylex from '@stylexjs/stylex';

// The correction cards of the match page. No frame: shared components on the result tokens.
const touchTarget = 'calc(var(--space-40) + var(--space-12))';

export const resultCorrectionStyles = stylex.create({
  section: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  sectionTitle: {
    margin: 0,
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-tight)',
    overflowWrap: 'anywhere'
  },
  // One correction: the card of the request, then its score, actions and history.
  correction: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    minWidth: 0,
    borderRadius: 'var(--radius-20)',
    // Not `anywhere`: the scoreboard would split names mid-word.
    overflowWrap: 'break-word'
  },
  card: { gap: 'var(--space-12)', minWidth: 0 },
  badges: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-8)', minWidth: 0 },
  facts: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-3)',
    margin: 0,
    minWidth: 0
  },
  factLabel: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  factValue: { margin: 0, fontSize: 'var(--font-size-15)', overflowWrap: 'anywhere' },
  proposed: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  proposedLabel: {
    margin: 0,
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)'
  },
  muted: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere'
  },
  error: { margin: 0, color: 'var(--color-red)', overflowWrap: 'anywhere' },
  // Frames CBxOY and creKZ: full-width actions, one under the other.
  actions: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)', minWidth: 0 },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-6)',
    margin: 0,
    paddingInlineStart: 'var(--space-12)',
    fontSize: 'var(--font-size-14)'
  },
  summary: {
    display: 'flex',
    alignItems: 'center',
    minHeight: touchTarget,
    fontWeight: 'var(--font-weight-semibold)',
    cursor: 'pointer',
    ':focus-visible': {
      outline: 'var(--border-width-lg) solid var(--color-green)',
      outlineOffset: 'var(--space-1)'
    }
  }
});
