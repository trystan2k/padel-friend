import * as stylex from '@stylexjs/stylex';

// Claim-verify frames: ewmqC ask for a link, A1SWuV link sent, qGOYb couldn't send, e8xIw1 link
// expired. This screen predates them: it lists the options in a card and hands over to recovery.
export const styles = stylex.create({
  optionsCard: { gap: 'var(--space-6)' },
  step: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  optionsTitle: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  optionsCopy: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-comfortable)'
  }
});
