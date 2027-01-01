import * as stylex from '@stylexjs/stylex';

// Frames y4Zeg and WF3uW: 24px around and between the parts, 16px inside "your place", 12px from a
// heading to its card.
export const styles = stylex.create({
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-24)',
    paddingBlockStart: 'var(--space-24)',
    paddingBlockEnd: 'var(--space-32)',
    paddingInlineStart: 'max(var(--space-24), env(safe-area-inset-left, 0px))',
    paddingInlineEnd: 'max(var(--space-24), env(safe-area-inset-right, 0px))'
  },
  place: { display: 'flex', flexDirection: 'column', gap: 'var(--space-16)' },
  chips: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-8)' },
  members: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)' },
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
