import * as stylex from '@stylexjs/stylex';

const REDUCED = '@media (prefers-reduced-motion: reduce)';
const FORCED = '@media (forced-colors: active)';

// Frames NzW2A and qAGwf: 12/16 inset, 12px gap, 48x28 track with a 20px knob.
export const styles = stylex.create({
  row: {
    boxSizing: 'border-box',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 'var(--space-12)',
    width: '100%',
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    paddingBlock: 'var(--space-12)',
    paddingInline: 'var(--space-16)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    cursor: 'pointer'
  },
  disabled: { cursor: 'default', opacity: 0.6 },
  saving: { cursor: 'progress' },
  text: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'calc(var(--space-40) * 2)',
    minWidth: 0,
    overflowWrap: 'anywhere'
  },
  title: {
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  meta: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  track: {
    boxSizing: 'border-box',
    display: 'flex',
    flexShrink: 0,
    // Stays at the end also on a line of its own.
    marginInlineStart: 'auto',
    width: 'calc(var(--space-40) + var(--space-8))',
    height: 'calc(var(--space-24) + var(--space-4))',
    padding: 'var(--space-4)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: { default: 'var(--color-line)', '[data-checked]': 'var(--color-green)' },
    // The fill is dropped in forced colours, so the shape needs an edge.
    outline: { default: null, [FORCED]: 'var(--border-width-sm) solid CanvasText' },
    transitionProperty: 'background-color',
    transitionDuration: { default: '150ms', [REDUCED]: '0s' }
  },
  trackSaving: { opacity: 0.6 },
  knob: {
    width: 'var(--space-20)',
    height: 'var(--space-20)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: { default: 'var(--color-surface)', [FORCED]: 'CanvasText' },
    transform: { default: 'translateX(0)', '[data-checked]': 'translateX(var(--space-20))' },
    transitionProperty: 'transform',
    transitionDuration: { default: '150ms', [REDUCED]: '0s' }
  }
});
