import * as stylex from '@stylexjs/stylex';

export const styles = stylex.create({
  // The picker button ends where the glyph ends, so a tap on the glyph reaches it.
  input: {
    appearance: 'none',
    paddingInlineEnd: 'var(--space-12)',
    '::-webkit-date-and-time-value': { textAlign: 'start' },
    '::-webkit-calendar-picker-indicator': {
      width: 'var(--space-20)',
      height: 'var(--space-20)',
      margin: 0,
      padding: 'var(--space-4)',
      opacity: 0,
      cursor: 'pointer'
    }
  }
});
