import * as stylex from '@stylexjs/stylex';

export const matchResultStyles = stylex.create({
  card: { display: 'grid', minWidth: 0, margin: 0 },
  summary: {
    listStyle: 'none',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    minHeight: 'calc(var(--space-40) + var(--space-4))',
    paddingBlock: 0,
    paddingInline: 'var(--space-12)',
    borderRadius: 'var(--radius-10)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-line)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)',
    fontWeight: 'var(--font-weight-regular)'
  },
  recap: { display: 'grid', gap: 'var(--space-10)', margin: 0 },
  heading: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--space-20)'
  },
  copy: { margin: 0, color: 'var(--color-muted)', overflowWrap: 'anywhere' }
});

export const matchResultReviewStyles = stylex.create({
  resultCard: { display: 'grid', gap: 'var(--space-10)', minWidth: 0, overflowWrap: 'anywhere' },
  compactLifecycle: {
    display: 'grid',
    gap: 'var(--space-3)',
    minWidth: 0
  },
  resultHeader: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 'var(--space-8)',
    minWidth: 0
  },
  groupHeading: {
    margin: 0,
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-tight)',
    fontWeight: 'var(--font-weight-bold)'
  },
  statusBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    paddingBlock: 'var(--space-4)',
    paddingInline: 'var(--space-10)',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-surface-2)',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-bold)',
    overflowWrap: 'anywhere'
  },
  statusAwaiting: { backgroundColor: 'var(--color-surface-2)', color: 'var(--color-muted)' },
  resultMeta: {
    display: 'grid',
    gap: 'var(--space-3)',
    margin: 0,
    color: 'var(--color-muted)',
    overflowWrap: 'anywhere'
  },
  srOnly: {
    position: 'absolute',
    width: 'var(--space-1)',
    height: 'var(--space-1)',
    padding: 0,
    margin: 0,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap'
  },
  rankedBlockedTitle: {
    margin: 0,
    color: 'var(--color-amber)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)'
  },
  // The long message keeps its glyph beside the title (frame geYGM).
  rankedBlockedNotice: { alignItems: 'flex-start' },
  // Inside a `Notice`: a heading for the outline, in the message's own type.
  rankedBlockedNoticeTitle: {
    margin: 0,
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  impactCopy: { margin: 0, color: 'var(--color-muted)', overflowWrap: 'anywhere' },
  actionRow: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-8)', minWidth: 0 },
  action: { flex: '1 1 calc(var(--space-40) * 4)', minWidth: 0 },
  correctionAction: { flex: '1 1 calc(var(--space-40) * 4)', minWidth: 0 },
  inlineFeedback: {
    margin: 0,
    padding: 'var(--space-8)',
    borderRadius: 'var(--radius-10)',
    backgroundColor: 'var(--color-surface-2)',
    color: 'var(--color-text)',
    overflowWrap: 'anywhere'
  },
  feedbackError: { color: 'var(--color-red)' },
  feedbackSuccess: { color: 'var(--color-green)' },
  reviewBackdrop: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'var(--color-bg)',
    opacity: 0.97,
    zIndex: 20
  },
  reviewViewport: {
    position: 'fixed',
    inset: 0,
    zIndex: 21,
    display: 'grid',
    placeItems: 'center',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    padding: 'var(--space-12)'
  },
  reviewPopup: {
    position: 'relative',
    display: 'grid',
    gap: 'var(--space-12)',
    width: 'min(100%, calc(var(--space-40) * 9))',
    maxHeight: 'calc(100dvh - var(--space-20) - var(--space-4))',
    overflowY: 'auto',
    padding: 'var(--space-14)',
    borderWidth: 'var(--border-width-sm)',
    borderStyle: 'solid',
    borderColor: 'var(--color-line)',
    borderRadius: 'var(--radius-16)',
    backgroundColor: 'var(--color-surface)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-13)',
    overscrollBehavior: 'contain'
  },
  dialogHeader: { display: 'grid', gap: 'var(--space-3)' },
  dialogError: { margin: 0, color: 'var(--color-red)', overflowWrap: 'anywhere' }
});
