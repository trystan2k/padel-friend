import * as stylex from '@stylexjs/stylex';

// Frames cAqsQ, Z0gRd, qNVpA, VsIDE: 20px gutter, 24px between groups, 12px heading to card.
export const centerStyles = stylex.create({
  page: {
    minHeight: '100%',
    color: 'var(--color-text)',
    backgroundColor: 'var(--color-bg)',
    fontFamily: 'var(--font-family-body)'
  },
  panel: {
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto',
    minWidth: 0
  },
  // One row that scrolls to the screen edge; the block padding leaves room for the focus ring.
  filters: {
    display: 'flex',
    gap: 'var(--space-8)',
    overflowX: 'auto',
    overscrollBehaviorX: 'contain',
    scrollbarWidth: 'none',
    scrollPaddingInline: 'var(--space-20)',
    paddingBlock: 'var(--space-8)',
    paddingInline: 'var(--space-20)'
  },
  filter: { flexShrink: 0, whiteSpace: 'nowrap' },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-24)',
    minWidth: 0,
    paddingInline: 'var(--space-20)',
    paddingBlockStart: 'var(--space-12)',
    paddingBlockEnd: 'var(--space-24)'
  },
  group: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    minWidth: 0
  },
  // Looks like the frame's header link while staying a button.
  markAll: {
    borderStyle: 'none',
    borderWidth: 0,
    padding: 0,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    justifyContent: 'flex-end',
    textAlign: 'start',
    // Stays focusable while disabled, so the state is the ARIA attribute.
    '[aria-disabled="true"]': { cursor: 'not-allowed', opacity: 0.6 }
  },
  // The row draws its own inset; a message under it lines up with that inset.
  rowMessage: {
    paddingInline: 'var(--space-16)',
    paddingBlockEnd: 'var(--space-14)'
  },
  more: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  empty: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)'
  },
  skeletonRow: {
    display: 'flex',
    gap: 'var(--space-12)',
    paddingBlock: 'var(--space-14)',
    paddingInline: 'var(--space-16)'
  },
  skeletonTile: {
    width: 'var(--space-40)',
    height: 'var(--space-40)',
    flexShrink: 0,
    borderRadius: 'var(--radius-12)',
    backgroundColor: 'var(--color-surface-2)'
  },
  skeletonText: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)', flex: 1 },
  skeletonLine: {
    height: 'var(--space-16)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-surface-2)'
  },
  skeletonShort: { width: '60%' }
});
