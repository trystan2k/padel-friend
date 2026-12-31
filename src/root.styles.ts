import * as stylex from '@stylexjs/stylex';

export const rootStyles = stylex.create({
  pageHeader: {
    minWidth: 0,
    // Reserve room for the global chips only where they intersect the widest (640px) content column:
    // viewports under 640px + 2 x (chips 96px + 18px inset).
    paddingInlineEnd: {
      default: 0,
      '@media (max-width: 879px)': 'calc(var(--space-40) * 2 + var(--space-8) * 3)'
    },
    overflowWrap: 'anywhere'
  },
  // An error screen without a header starts below `controls`, which would cover its first lines.
  belowChips: {
    paddingBlockStart: {
      default:
        'calc(env(safe-area-inset-top, 0px) + var(--space-18) + var(--space-8) + var(--space-40) + var(--space-4) + var(--space-8))',
      [stylex.when.ancestor(':has([data-route-chrome="navigation"])')]:
        'max(var(--space-20), env(safe-area-inset-top, 0px))'
    }
  },
  controls: {
    position: 'absolute',
    top: 'calc(var(--space-18) + var(--space-8))',
    right: 'var(--space-18)',
    display: {
      default: 'flex',
      [stylex.when.ancestor(':has([data-route-chrome="navigation"])')]: 'none'
    },
    gap: 'var(--space-8)'
  },
  // Pinned over the sticky public header row, above it.
  homeControls: {
    position: 'fixed',
    zIndex: 4,
    top: 'calc(var(--space-16) + env(safe-area-inset-top, 0px))',
    right:
      'max(var(--space-24), calc((100% - var(--space-40) * 12) / 2 + var(--space-24)), env(safe-area-inset-right, 0px))'
  },
  homeChip: {
    boxSizing: 'border-box',
    borderRadius: 'var(--radius-14)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-hairline)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)'
  },
  homeIcon: { display: 'block', width: 'var(--space-20)', height: 'var(--space-20)' },
  chip: {
    position: 'relative',
    display: 'grid',
    placeItems: 'center',
    width: 'calc(var(--space-40) + var(--space-4))',
    height: 'calc(var(--space-40) + var(--space-4))',
    borderRadius: 'var(--radius-full)',
    borderWidth: 0,
    backgroundColor: 'var(--color-surface-2)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-12)',
    color: 'var(--color-muted)'
  },
  chipText: { pointerEvents: 'none', textTransform: 'uppercase' },
  locale: {
    position: 'absolute',
    inset: 0,
    opacity: 0,
    cursor: 'pointer',
    appearance: 'none',
    boxSizing: 'border-box',
    minBlockSize: 'calc(var(--space-40) + var(--space-4))',
    inlineSize: '100%'
  },
  focusChip: {
    ':has(:focus-visible)': {
      outline: 'var(--focus-width) solid var(--color-focus)',
      outlineOffset: 'var(--focus-offset)'
    }
  },
  localeText: { color: 'var(--color-text)' }
});
