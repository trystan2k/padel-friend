import * as stylex from '@stylexjs/stylex';

const spin = stylex.keyframes({ to: { transform: 'rotate(360deg)' } });
const appear = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
const REDUCED = '@media (prefers-reduced-motion: reduce)';

// Frame F77Yo: a Card whose open state stacks head, flags, fit line and actions, and whose answered
// states are one row of avatar, text and pill.
export const styles = stylex.create({
  item: { minWidth: 0, margin: 0, listStyle: 'none', fontFamily: 'var(--font-family-body)' },
  compact: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  head: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 'var(--space-12)',
    minWidth: 0
  },
  // A narrow card keeps room for the name; the level or pill drops below it first.
  text: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 'var(--space-2)',
    flex: '1 1 6em',
    minWidth: 0,
    overflowWrap: 'anywhere'
  },
  heading: {
    margin: 0,
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  openHeading: { fontSize: 'var(--font-size-18)' },
  compactHeading: { fontSize: 'var(--font-size-16)' },
  note: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  level: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    margin: 0,
    marginInlineStart: 'auto',
    minWidth: 0,
    maxWidth: '100%',
    textAlign: 'end'
  },
  levelValue: {
    fontSize: 'var(--font-size-22)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  levelLabel: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  flags: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-6)' },
  fit: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-8)',
    margin: 0,
    minWidth: 0,
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere'
  },
  fitIcon: {
    display: 'flex',
    flexShrink: 0,
    width: 'var(--space-18)',
    height: 'var(--space-18)',
    color: 'var(--color-green)'
  },
  actions: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-8)' },
  // Each button also sizes to the other's label (`data-peer`), so the two are always equally wide and
  // stack exactly when the longer label no longer fits half the row.
  action: {
    position: 'relative',
    flex: '1 1 max-content',
    flexDirection: 'column',
    gap: 0,
    minWidth: 0,
    '::after': {
      content: 'attr(data-peer)',
      height: 0,
      overflow: 'hidden',
      visibility: 'hidden'
    }
  },
  // Frames MNJjn, a3fWM: a Decline that waits mutes its label instead of fading like other buttons.
  decline: {
    color: {
      default: 'var(--color-text)',
      ':disabled': 'var(--color-muted)',
      '[aria-disabled="true"]': 'var(--color-muted)'
    },
    opacity: { default: null, ':disabled': 1, '[aria-disabled="true"]': 1 }
  },
  // Takes the room of Decline's outline, so the two stay equally wide.
  approve: {
    borderWidth: 'var(--border-width-md)',
    borderColor: 'transparent'
  },
  // The label keeps its box while the spinner covers it, so nothing moves.
  busyLabel: { opacity: 0 },
  spinner: {
    position: 'absolute',
    inset: 0,
    margin: 'auto',
    width: 'var(--space-18)',
    height: 'var(--space-18)',
    animationName: { default: spin, [REDUCED]: 'none' },
    animationDuration: '1s',
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite'
  },
  compactAction: { marginBlockStart: 'var(--space-8)' },
  pill: { marginInlineStart: 'auto' },
  answered: {
    animationName: { default: appear, [REDUCED]: 'none' },
    animationDuration: '200ms',
    animationTimingFunction: 'ease-out'
  }
});
