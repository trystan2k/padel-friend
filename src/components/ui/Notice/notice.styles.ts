import * as stylex from '@stylexjs/stylex';

// Frame pScvz: tone-soft box, radius 14, 12/14 padding, 10px gap, a 16/800 glyph beside a
// 15/600 message. The text colour is set on the box, so glyph and message share it.
export const styles = stylex.create({
  root: {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-10)',
    minWidth: 0,
    margin: 0,
    padding: 'var(--space-12) var(--space-14)',
    borderRadius: 'var(--radius-14)',
    overflowWrap: 'anywhere'
  },
  neutral: { backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' },
  success: { backgroundColor: 'var(--color-green-soft)', color: 'var(--color-green-ink)' },
  warning: { backgroundColor: 'var(--color-amber-soft)', color: 'var(--color-amber)' },
  error: { backgroundColor: 'var(--color-red-soft)', color: 'var(--color-red)' },
  glyph: {
    display: 'flex',
    flexShrink: 0,
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  body: {
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 'var(--space-8)',
    minWidth: 0
  },
  bodyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 'var(--space-10)'
  },
  message: {
    display: 'flex',
    flexDirection: 'column',
    alignSelf: 'stretch',
    gap: 'var(--space-2)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  messageBeside: {
    alignSelf: 'center',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'calc(var(--space-40) * 4)'
  }
});
