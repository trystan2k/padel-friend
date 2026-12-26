import * as stylex from '@stylexjs/stylex';

// Frame a1dSRh: borderless 13px bold pill, sentence case. Casing belongs to the translated copy, so there is
// no text-transform or tracking here. Soft-green chips carry green-ink for contrast.
export const styles = stylex.create({
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 'var(--space-4)',
    paddingBlock: 'var(--space-4)',
    paddingInline: 'var(--space-10)',
    borderRadius: 'var(--radius-full)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  icon: { width: 'var(--space-14)', height: 'var(--space-14)', flexShrink: 0 },
  positive: { backgroundColor: 'var(--color-green-soft)', color: 'var(--color-green-ink)' },
  neutral: { backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' },
  muted: { backgroundColor: 'var(--color-surface-2)', color: 'var(--color-muted)' },
  danger: { backgroundColor: 'var(--color-red-soft)', color: 'var(--color-red)' },
  guest: { backgroundColor: 'var(--color-amber)', color: 'var(--color-bg)' },
  // Lime does not flip with the theme, so neither does its ink.
  highlight: { backgroundColor: 'var(--color-lime)', color: 'var(--color-green-deep)' },
  warning: { backgroundColor: 'var(--color-amber-soft)', color: 'var(--color-amber)' },
  summary: {
    display: 'inline-flex',
    padding: 'var(--space-4) var(--space-10)',
    borderRadius: 'var(--radius-12)',
    backgroundColor: 'var(--color-green-soft)',
    color: 'var(--color-green-ink)',
    fontSize: 'var(--font-size-13)'
  }
});
