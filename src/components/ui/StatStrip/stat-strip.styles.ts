import * as stylex from '@stylexjs/stylex';

// Frame OJlhR: a card of equal columns, value over label, with a 32px hairline between them. The
// facts stack only when enlarged text leaves less than about six characters for each.
const narrow = '@container (max-width: 17em)';

export const styles = stylex.create({
  // The query's `em` follows the text size, not only the width.
  card: {
    containerType: 'inline-size',
    paddingBlock: 'var(--space-14)',
    paddingInline: 'var(--space-8)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-13)'
  },
  list: {
    display: 'grid',
    gridAutoFlow: { default: 'column', [narrow]: 'row' },
    // Equal shares, unless an unbroken value needs more than its own.
    gridAutoColumns: 'minmax(min-content, 1fr)',
    alignItems: 'stretch',
    rowGap: 'var(--space-12)',
    margin: 0
  },
  fact: {
    display: 'flex',
    flexDirection: 'column-reverse',
    justifyContent: 'flex-end',
    gap: 'var(--space-2)',
    minWidth: 0,
    paddingInline: 'var(--space-4)',
    textAlign: 'center',
    overflowWrap: 'anywhere'
  },
  // The 32px hairline before every fact but the first.
  divided: {
    position: 'relative',
    '::before': {
      content: '""',
      display: { default: 'block', [narrow]: 'none' },
      position: 'absolute',
      insetInlineStart: 0,
      top: 'calc(50% - var(--space-16))',
      height: 'var(--space-32)',
      width: 'var(--border-width-sm)',
      backgroundColor: 'var(--color-hairline)'
    }
  },
  value: {
    margin: 0,
    color: 'var(--color-text)',
    fontSize: 'var(--font-size-18)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  // On a narrow phone the value may break again, at its ordinary spaces only.
  unbroken: {
    // Without this the column could shrink to a single character and split a word.
    overflowWrap: 'normal',
    whiteSpace: { default: 'nowrap', '@container (max-width: 21em)': 'normal' }
  },
  label: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  }
});
