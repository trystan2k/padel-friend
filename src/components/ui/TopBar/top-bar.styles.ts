import * as stylex from '@stylexjs/stylex';

const target = 'calc(var(--space-40) + var(--space-8))';
const actionSlot = 'calc(var(--space-40) + var(--space-20) + var(--space-12))';

// Clubhouse top bar (frames eYIgj family, auth bars): 56px row, 8px side inset, 48px back target,
// centered 17/700 title between two equal side slots, and a text action (15/700 green) on the end.
// The bar owns the whole top chrome, so routes that use it also opt into data-route-chrome="navigation"
// and the global language/theme chips step aside instead of being reserved for.
// 200% text on a phone: the title needs the room more than it needs to be centred.
const NARROW = '@media (max-width: 280px)';
// Enlarged text alone: the bar's `em` follows the title size, so the end action takes a row of its own
// instead of splitting a word.
const LARGE_TEXT = '@container (max-width: 16em)';

export const topBarStyles = stylex.create({
  bar: {
    boxSizing: 'border-box',
    // A row that wraps when narrow, so the end action drops under the title instead of squeezing it.
    display: { default: 'grid', [NARROW]: 'flex' },
    flexWrap: 'wrap',
    containerType: 'inline-size',
    alignSelf: 'stretch',
    fontSize: 'var(--font-size-17)',
    gridTemplateColumns: '1fr minmax(0, auto) 1fr',
    alignItems: 'center',
    minHeight: 'calc(var(--space-40) + var(--space-16))',
    paddingInlineStart: 'max(var(--space-8), env(safe-area-inset-left))',
    paddingInlineEnd: 'max(var(--space-8), env(safe-area-inset-right))',
    paddingBlockStart: 'env(safe-area-inset-top)'
  },
  startSlot: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    // Mirrors the end slot's minimum, so a long title stays centered between equal columns.
    minWidth: { default: actionSlot, [NARROW]: 0 }
  },
  endSlot: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginInlineStart: { default: null, [NARROW]: 'auto' },
    flexBasis: { default: null, [LARGE_TEXT]: '100%' },
    gridColumn: { default: null, [LARGE_TEXT]: '1 / -1' },
    minWidth: { default: actionSlot, [NARROW]: 0 }
  },
  // A filled end slot is never narrower than its action, so a long translated action wraps the
  // title instead of covering it. An empty one keeps the mirrored minimum.
  endSlotFilled: { minWidth: { default: 'min-content', [NARROW]: 0 } },
  back: {
    boxSizing: 'border-box',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: target,
    height: target,
    borderRadius: 'var(--radius-14)',
    color: 'var(--color-text)'
  },
  backButton: {
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    cursor: { default: 'pointer', ':disabled': 'not-allowed' }
  },
  icon: {
    width: 'calc(var(--space-20) + var(--space-4))',
    height: 'calc(var(--space-20) + var(--space-4))'
  },
  title: {
    margin: 0,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'calc(var(--space-40) * 3)',
    minWidth: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-17)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-snug)',
    textAlign: 'center',
    overflowWrap: 'break-word'
  },
  // The title beside the back target once the end action has moved below.
  titleStacked: { gridColumn: { default: null, [LARGE_TEXT]: '2 / -1' } },
  // A heading that only takes programmatic focus (screen-reader announcement) is not a control.
  headingFocus: { outline: 'none' },
  action: {
    boxSizing: 'border-box',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: target,
    minWidth: target,
    paddingInline: 'var(--space-8)',
    borderWidth: 0,
    borderRadius: 'var(--radius-14)',
    backgroundColor: 'transparent',
    color: 'var(--color-green)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)',
    cursor: 'pointer',
    textAlign: 'center',
    textDecoration: 'none',
    // A word is split only when a whole row cannot hold it.
    overflowWrap: 'break-word'
  }
});
