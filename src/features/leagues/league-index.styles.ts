import * as stylex from '@stylexjs/stylex';

// Frames Fj5bc and ACbEE under the Community head: 24px around and between the parts, 32px at the
// end, 12px from a heading to its card.
export const leagueIndex = stylex.create({
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-24)',
    paddingBlockStart: 'var(--space-24)',
    paddingBlockEnd: 'var(--space-32)',
    paddingInlineStart: 'max(var(--space-24), env(safe-area-inset-left, 0px))',
    paddingInlineEnd: 'max(var(--space-24), env(safe-area-inset-right, 0px))'
  },
  section: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  // Its own line under the dates.
  blocked: { display: 'block', color: 'var(--color-amber)' },
  text: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  error: {
    margin: 0,
    color: 'var(--color-red)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  }
});
