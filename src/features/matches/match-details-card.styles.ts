import * as stylex from '@stylexjs/stylex';

// Frame fo8Zn, "Details": a section header over a list card of note blocks (label over value).
export const matchDetailsCardStyles = stylex.create({
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    minWidth: 0
  },
  block: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-4)',
    margin: 0,
    padding: 'var(--space-16)',
    minWidth: 0,
    overflowWrap: 'anywhere'
  },
  label: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  value: {
    margin: 0,
    fontSize: 'var(--font-size-16)',
    lineHeight: 'var(--font-line-height-body)',
    // Organizers write notes with line breaks.
    whiteSpace: 'pre-line'
  }
});
