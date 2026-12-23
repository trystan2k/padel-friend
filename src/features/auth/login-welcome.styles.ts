import * as stylex from '@stylexjs/stylex';

// Frames wzWLt / FZlHy: 24px side insets, 14px rhythm, 20px under the app header, then title,
// (reset notice and resend row,) email, password, forgot link, Log in, "or", Google, sign-up prompt.
export const styles = stylex.create({
  page: {
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    minHeight: '100dvh',
    width: '100%',
    boxSizing: 'border-box',
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto',
    paddingInline: 'calc(var(--space-20) + var(--space-4))',
    paddingBlockEnd: 'max(calc(var(--space-20) + var(--space-4)), env(safe-area-inset-bottom))',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-14)'
  },
  // The header spans the page gutters, so its own rails replace them.
  // Its end margin tops the 14px page gap up to the frame's 20px above the title.
  header: {
    marginInline: 'calc(-1 * (var(--space-20) + var(--space-4)))',
    marginBlockEnd: 'var(--space-6)'
  },
  noticeIcon: { display: 'block', width: 'var(--space-20)', height: 'var(--space-20)' },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-14)'
  },
  // The 44px text-link targets overflow the text-height rows of the frame; the negative block
  // margin (text row - 44px target) / 2 keeps the surrounding flow at the frame positions.
  targetRow: {
    marginBlock: 'calc((var(--space-18) - var(--space-40) - var(--space-4)) / 2)'
  },
  // A prompt wraps to two lines on the smallest phones, where pulling it in would crowd its neighbours.
  promptRow: {
    marginBlock: {
      default: 'calc((var(--space-18) - var(--space-40) - var(--space-4)) / 2)',
      '@media (max-width: 359px)': 0
    }
  },
  forgotRow: {
    display: 'flex',
    justifyContent: 'flex-end',
    alignItems: 'center'
  },
  forgotLink: { position: 'relative' },
  promptText: { fontSize: 'var(--font-size-15)', fontWeight: 'var(--font-weight-regular)' }
});
