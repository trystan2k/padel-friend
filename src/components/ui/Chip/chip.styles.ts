import * as stylex from '@stylexjs/stylex';

// Frame wtM71: 44px radius-12 pill with a 14px bold label; off is a hairline surface, on is solid
// green. No check mark: the fill carries the state, and ARIA carries it for assistive tech.
// Buttons use `selected`; radios and checkboxes follow their `data-checked` attribute.
export const styles = stylex.create({
  chip: {
    boxSizing: 'border-box',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 'calc(var(--space-40) + var(--space-4))',
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    paddingBlock: 'var(--space-4)',
    paddingInline: 'var(--space-16)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: { default: 'var(--color-line)', '[data-checked]': 'var(--color-green)' },
    borderRadius: 'var(--radius-12)',
    backgroundColor: { default: 'var(--color-surface)', '[data-checked]': 'var(--color-green)' },
    color: { default: 'var(--color-text)', '[data-checked]': 'var(--color-on-green)' },
    opacity: { default: 1, '[data-disabled]': 0.6 },
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)',
    textAlign: 'center',
    overflowWrap: 'anywhere',
    cursor: { default: 'pointer', '[data-disabled]': 'default' }
  },
  selected: {
    borderColor: 'var(--color-green)',
    backgroundColor: 'var(--color-green)',
    color: 'var(--color-on-green)'
  }
});
