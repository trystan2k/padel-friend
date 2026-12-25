import * as stylex from '@stylexjs/stylex';

const stepButtonSize = 'calc(var(--space-40) + var(--space-8))';
const avatarSize = 'calc(var(--space-40) * 2 - var(--space-4))';
const badgeSize = 'calc(var(--space-24) + var(--space-4))';
const setupThumb = {
  width: 'var(--space-24)',
  height: 'var(--space-24)',
  borderWidth: 'var(--border-width-xl)',
  borderColor: 'var(--color-green)',
  backgroundColor: 'var(--color-surface)',
  boxShadow: 'var(--shadow-card)'
} as const;

export const onboardingStyles = stylex.create({
  content: { gap: 'var(--space-24)' },
  claimContent: { gap: 'var(--space-12)', paddingBlockStart: 'var(--space-4)' },
  intro: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)' },
  section: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  sectionHeader: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-8)'
  },
  sectionTitle: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-17)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  sectionTag: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  helper: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  reliability: { alignSelf: 'flex-start' },
  reliabilityRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 'var(--space-10)',
    paddingBlockStart: 'var(--space-14)',
    borderBlockStartWidth: 'var(--border-width-sm)',
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: 'var(--color-hairline)'
  },
  reliabilityCopy: { flex: '1 1 calc(var(--space-40) * 4)', minWidth: 0 },
  label: {
    color: 'var(--color-text)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  levelCard: { gap: 'var(--space-10)' },
  setupLevelCard: { gap: 'var(--space-14)' },
  stepper: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-12)'
  },
  stepButton: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: stepButtonSize,
    height: stepButtonSize,
    padding: 0,
    borderWidth: 0,
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-surface-2)',
    color: 'var(--color-text)',
    cursor: { default: 'pointer', ':disabled': 'default', '[aria-disabled="true"]': 'default' },
    opacity: { default: 1, ':disabled': 0.6, '[aria-disabled="true"]': 0.4 }
  },
  stepIcon: { display: 'block', width: 'var(--space-20)', height: 'var(--space-20)' },
  valueRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: 'var(--space-12)'
  },
  levelValue: {
    fontSize: 'var(--font-size-52)',
    lineHeight: 'var(--font-line-height-tight)',
    fontWeight: 'var(--font-weight-extrabold)',
    fontVariantNumeric: 'tabular-nums'
  },
  estimated: { display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' },
  estimatedRow: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 'var(--space-12)'
  },
  locked: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 'var(--space-4)',
    backgroundColor: 'var(--color-surface-2)',
    color: 'var(--color-text)',
    padding: 'var(--space-4) var(--space-10)',
    borderRadius: 'var(--radius-20)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-bold)'
  },
  track: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    height: 'calc(var(--space-40) + var(--space-8))'
  },
  rail: (percent: string) => ({
    width: '100%',
    height: 'var(--space-6)',
    borderRadius: 'var(--space-3)',
    boxShadow: 'inset 0 0 0 var(--border-width-sm) var(--color-muted)',
    backgroundImage: `linear-gradient(to right, var(--color-green) ${percent}, var(--color-surface-2) ${percent})`
  }),
  slider: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    margin: 0,
    padding: 0,
    border: 0,
    appearance: 'none',
    backgroundColor: 'transparent',
    cursor: 'pointer',
    '::-webkit-slider-thumb': {
      appearance: 'none',
      width: 'var(--space-20)',
      height: 'var(--space-20)',
      boxSizing: 'border-box',
      borderRadius: 'var(--radius-full)',
      borderWidth: 'var(--border-width-lg)',
      borderStyle: 'solid',
      borderColor: 'var(--color-surface)',
      backgroundColor: 'var(--color-green)'
    },
    '::-moz-range-thumb': {
      appearance: 'none',
      width: 'var(--space-20)',
      height: 'var(--space-20)',
      boxSizing: 'border-box',
      borderRadius: 'var(--radius-full)',
      borderWidth: 'var(--border-width-lg)',
      borderStyle: 'solid',
      borderColor: 'var(--color-surface)',
      backgroundColor: 'var(--color-green)'
    },
    '@media (forced-colors: active)': { appearance: 'auto' },
    ':focus-visible': {
      outline: 'var(--focus-width) solid var(--color-focus)',
      outlineOffset: 'var(--focus-offset)'
    },
    ':disabled': { cursor: 'default', opacity: 0.65 }
  },
  setupSlider: {
    '::-webkit-slider-thumb': setupThumb,
    '::-moz-range-thumb': setupThumb
  },
  endpoints: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: 'var(--space-8)',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  fieldset: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)' },
  legend: {
    fontWeight: 'var(--font-weight-semibold)',
    marginBlockEnd: 'var(--space-12)'
  },
  disabled: { cursor: 'default', opacity: 0.65 },
  noticeIcon: { flexShrink: 0, width: 'var(--space-20)', height: 'var(--space-20)' },
  identity: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  identityRow: { display: 'flex', alignItems: 'flex-start', gap: 'var(--space-16)' },
  identityField: { flex: 1, minWidth: 0 },
  avatarPicker: {
    position: 'relative',
    flexShrink: 0,
    width: avatarSize,
    height: avatarSize,
    borderRadius: 'var(--radius-full)',
    ':focus-within': {
      outline: 'var(--focus-width) solid var(--color-focus)',
      outlineOffset: 'var(--focus-offset)'
    }
  },
  avatarDisc: {
    boxSizing: 'border-box',
    display: 'grid',
    placeItems: 'center',
    width: '100%',
    height: '100%',
    borderRadius: 'var(--radius-full)',
    objectFit: 'cover'
  },
  avatarEmpty: {
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'dashed',
    borderColor: 'var(--color-line)',
    backgroundColor: 'var(--color-green-soft)',
    color: 'var(--color-green)',
    fontSize: 'var(--font-size-22)',
    fontWeight: 'var(--font-weight-extrabold)'
  },
  avatarPlaceholder: { display: 'block', width: 'var(--space-32)', height: 'var(--space-32)' },
  cameraBadge: {
    position: 'absolute',
    insetBlockEnd: 'calc(-1 * var(--space-2))',
    insetInlineEnd: 'calc(-1 * var(--space-2))',
    boxSizing: 'border-box',
    display: 'grid',
    placeItems: 'center',
    width: badgeSize,
    height: badgeSize,
    borderWidth: 'var(--border-width-lg)',
    borderStyle: 'solid',
    borderColor: 'var(--color-bg)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-green)',
    color: 'var(--color-on-green)'
  },
  cameraIcon: { display: 'block', width: 'var(--space-14)', height: 'var(--space-14)' },
  avatarFile: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    margin: 0,
    borderRadius: 'var(--radius-full)',
    opacity: 0,
    cursor: 'pointer',
    ':disabled': { cursor: 'default' }
  },
  photoActions: {
    // Takes no space (nor a gap) while empty, except on touch devices.
    display: {
      default: 'flex',
      ':empty': { default: 'none', '@media (pointer: coarse)': 'flex' }
    },
    flexWrap: 'wrap',
    gap: 'var(--space-12)',
    minHeight: {
      default: null,
      '@media (pointer: coarse)': 'calc(var(--space-40) + var(--space-4))'
    }
  },
  bio: {
    minHeight: 'calc(var(--space-40) * 2 + var(--space-16))',
    paddingBlock: 'var(--space-12)',
    lineHeight: 'var(--font-line-height-body)',
    resize: 'vertical'
  },
  bioCounter: { textAlign: 'end' }
});
