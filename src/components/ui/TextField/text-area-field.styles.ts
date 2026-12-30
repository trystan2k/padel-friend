import * as stylex from '@stylexjs/stylex';

// The one-line start keeps the 52px control of the frames; `tall` is the 72px input area plus its
// padding (frame CWJkF, reason field).
export const styles = stylex.create({
  textarea: {
    fieldSizing: 'content',
    resize: 'none',
    paddingBlock: 'var(--space-12)',
    lineHeight: 'var(--font-line-height-comfortable)',
    textOverflow: 'clip'
  },
  tall: { minHeight: 'calc(var(--space-40) * 2 + var(--space-16))' },
  helperRow: { display: 'flex', justifyContent: 'space-between', gap: 'var(--space-12)' },
  counter: {
    flexShrink: 0,
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)'
  }
});
