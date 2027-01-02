import * as stylex from '@stylexjs/stylex';

// Frames Qstxv, kmr4Y and HZxAl.
export const find = stylex.create({
  content: {
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    gap: 'var(--space-24)',
    minWidth: 0,
    paddingBlockStart: 'var(--space-8)',
    paddingBlockEnd: 'var(--space-24)'
  },
  group: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  // The chip row spans the page gutters, and its block padding for the focus ring adds no space.
  chips: {
    marginBlock: 'calc(-1 * var(--space-8))',
    marginInline: 'calc(-1 * var(--space-20))',
    paddingInline: 'var(--space-20)',
    scrollPaddingInline: 'var(--space-20)'
  },
  // The field's own button clears the search.
  input: { '::-webkit-search-cancel-button': { display: 'none' } }
});
