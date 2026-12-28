import * as stylex from '@stylexjs/stylex';

// One row that scrolls to the screen edge and never wraps: each chip keeps its own width. The block
// padding leaves room for the focus ring.
export const styles = stylex.create({
  row: {
    display: 'grid',
    gridAutoFlow: 'column',
    gridAutoColumns: 'max-content',
    justifyContent: 'start',
    gap: 'var(--space-8)',
    minWidth: 0,
    overflowX: 'auto',
    overscrollBehaviorX: 'contain',
    scrollbarWidth: 'none',
    paddingBlock: 'var(--space-8)'
  }
});
