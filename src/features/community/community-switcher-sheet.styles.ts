import * as stylex from '@stylexjs/stylex';

// Frames OdU52 and A8FSXv: what the sheet adds to its parts.
export const switcherStyles = stylex.create({
  // The sheet scrolls; a shrinking card would clip its rows instead.
  card: { flexShrink: 0 },
  group: { display: 'flex', flexDirection: 'column', flexShrink: 0, gap: 'var(--space-12)' },
  // The sections stay items of the column around them.
  veil: { display: 'contents' },
  hidden: { visibility: 'hidden' }
});
