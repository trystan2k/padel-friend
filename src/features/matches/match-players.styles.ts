import * as stylex from '@stylexjs/stylex';

const paragraph = {
  margin: 0,
  color: 'var(--color-muted)',
  fontSize: 'var(--font-size-14)',
  lineHeight: 'var(--font-line-height-comfortable)'
} as const;

// Frame xC04T: the match line, then groups and titled lists.
export const matchPlayersStyles = stylex.create({
  summary: paragraph,
  note: paragraph,
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    minWidth: 0
  }
});
