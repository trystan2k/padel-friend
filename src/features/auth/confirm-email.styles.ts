import * as stylex from '@stylexjs/stylex';

// Frame g0ssH: 72px envelope badge under the stepper, the address card, three numbered steps, the
// spam tip and the sign-in row; the expiry note and resend action sit in the sticky bar.
const badgeSize = 'calc(var(--space-40) + var(--space-32))';
const numberSize = 'calc(var(--space-24) + var(--space-2))';

export const styles = stylex.create({
  badge: {
    display: 'flex',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    width: badgeSize,
    height: badgeSize,
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-green-soft)',
    color: 'var(--color-green)'
  },
  badgeIcon: {
    display: 'block',
    width: 'calc(var(--space-32) + var(--space-2))',
    height: 'calc(var(--space-32) + var(--space-2))'
  },
  emailCard: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-10)',
    paddingBlock: 'var(--space-12)',
    paddingInline: 'var(--space-14)',
    backgroundColor: 'var(--color-surface)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-line)',
    borderRadius: 'var(--radius-14)'
  },
  emailIcon: {
    display: 'block',
    flexShrink: 0,
    width: 'var(--space-18)',
    height: 'var(--space-18)',
    color: 'var(--color-muted)'
  },
  email: {
    flex: 1,
    minWidth: 0,
    overflowWrap: 'anywhere',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  change: {
    flexShrink: 0,
    justifyContent: 'center',
    // The 44px target overflows the text row, so the card keeps the frame's height.
    marginBlock: 'calc((var(--space-18) - var(--space-40) - var(--space-4)) / 2)',
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    cursor: 'pointer'
  },
  steps: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    margin: 0,
    paddingBlock: 'var(--space-4)',
    paddingInline: 0,
    listStyleType: 'none'
  },
  step: { display: 'flex', alignItems: 'center', gap: 'var(--space-12)' },
  stepNumber: {
    display: 'flex',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    width: numberSize,
    height: numberSize,
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-green-soft)',
    color: 'var(--color-green)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  stepText: {
    minWidth: 0,
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  tip: {
    display: 'flex',
    gap: 'var(--space-10)',
    paddingBlock: 'var(--space-10)',
    paddingInline: 'var(--space-12)',
    backgroundColor: 'var(--color-surface-2)',
    borderRadius: 'var(--radius-12)',
    color: 'var(--color-muted)'
  },
  tipIcon: {
    display: 'block',
    flexShrink: 0,
    width: 'var(--space-16)',
    height: 'var(--space-16)',
    marginBlockStart: 'var(--space-2)'
  },
  tipText: {
    margin: 0,
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  prompt: { fontSize: 'var(--font-size-15)' },
  sent: {
    display: 'block',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)',
    textAlign: 'center'
  },
  failed: { textAlign: 'center' },
  // Muted rather than dimmed, so the countdown stays readable.
  // Replaces the button's own [aria-disabled] dimming; a plain opacity does not reach that rule.
  coolingDown: { color: 'var(--color-muted)', '[aria-disabled="true"]': { opacity: 1 } }
});
