import * as stylex from '@stylexjs/stylex';

// Frame Ilxwe: 15px semibold label, 52px control, radius 12, 1.5px line border, 16px value text
// (16px also keeps iOS from zooming on focus), 14px helper. The border and focus ring sit on the
// wrapper so the icons read as part of the field; the input fills it, so the whole box is tappable.
export const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', minWidth: 0 },
  label: {
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  hiddenLabel: {
    position: 'absolute',
    width: 'var(--space-1)',
    height: 'var(--space-1)',
    overflow: 'hidden',
    clipPath: 'inset(50%)'
  },
  control: {
    boxSizing: 'border-box',
    display: 'flex',
    width: '100%',
    minWidth: 0,
    backgroundColor: 'var(--color-surface)',
    borderWidth: 'var(--border-width-md)',
    borderStyle: 'solid',
    borderColor: 'var(--color-line)',
    borderRadius: 'var(--radius-12)',
    opacity: { default: 1, [stylex.when.descendant(':disabled')]: 0.6 }
  },
  controlInvalid: { borderColor: 'var(--color-red)' },
  input: {
    boxSizing: 'border-box',
    flex: 1,
    width: '100%',
    minWidth: 0,
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    borderWidth: 0,
    borderRadius: 'var(--radius-12)',
    backgroundColor: 'transparent',
    paddingInline: 'var(--space-12)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-16)',
    '::placeholder': { color: 'var(--color-muted)', opacity: 1 },
    ':disabled': { cursor: 'not-allowed' }
  },
  inputAfterIcon: { paddingInlineStart: 'var(--space-10)' },
  inputBeforeAction: { paddingInlineEnd: 'var(--space-8)' },
  leadingIcon: {
    display: 'block',
    flexShrink: 0,
    alignSelf: 'center',
    width: 'var(--space-20)',
    height: 'var(--space-20)',
    marginInlineStart: 'var(--space-12)',
    color: 'var(--color-muted)'
  },
  trailingAction: {
    display: 'flex',
    flexShrink: 0,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    width: 'calc(var(--space-40) + var(--space-4))',
    height: 'calc(var(--space-40) + var(--space-4))',
    marginInlineEnd: 'var(--space-4)',
    padding: 0,
    borderWidth: 0,
    borderRadius: 'var(--radius-8)',
    backgroundColor: 'transparent',
    color: 'var(--color-muted)',
    cursor: { default: 'pointer', ':disabled': 'not-allowed' }
  },
  trailingIcon: { display: 'block', width: 'var(--space-20)', height: 'var(--space-20)' },
  helper: {
    margin: 0,
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)',
    color: 'var(--color-muted)'
  },
  error: {
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    color: 'var(--color-red)'
  }
});
