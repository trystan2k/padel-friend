import * as stylex from '@stylexjs/stylex';

// Frame t0OTw "Notice gutter": 8px above, 20px sides, stretched across the page column.
export const refreshStatusStyles = stylex.create({
  gutter: {
    alignSelf: 'stretch',
    paddingBlockStart: 'var(--space-8)',
    paddingInline: 'var(--space-20)'
  },
  flush: { paddingInline: 0 }
});
