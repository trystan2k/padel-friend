import * as stylex from '@stylexjs/stylex';

const text = {
  margin: 0,
  fontFamily: 'var(--font-family-body)',
  lineHeight: 'var(--font-line-height-comfortable)',
  overflowWrap: 'anywhere'
} as const;

// SetScore's own breakpoint: under it the set label takes its own line.
const NARROW = '@container (max-width: 20.2em)';

// Frames mychJ, lKv9B and GPo9z.
export const recordResultStyles = stylex.create({
  page: {
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 16)',
    minHeight: '100dvh',
    marginInline: 'auto',
    fontFamily: 'var(--font-family-body)',
    color: 'var(--color-text)'
  },
  form: { display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0 },
  content: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    gap: 'var(--space-20)',
    minWidth: 0,
    paddingBlockStart: 'var(--space-8)',
    paddingBlockEnd: 'var(--space-24)',
    paddingInline: 'var(--space-20)'
  },
  contentWide: { gap: 'var(--space-24)' },
  fields: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'inherit',
    minWidth: 0,
    margin: 0,
    padding: 0,
    borderWidth: 0
  },
  teamsCard: { gap: 'var(--space-16)' },
  note: { ...text, fontSize: 'var(--font-size-14)', color: 'var(--color-muted)' },
  team: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)', minWidth: 0 },
  teamLabel: { ...text, fontSize: 'var(--font-size-14)', fontWeight: 'var(--font-weight-bold)' },
  player: { display: 'flex', alignItems: 'center', gap: 'var(--space-12)', minWidth: 0 },
  playerName: {
    ...text,
    fontSize: 'var(--font-size-16)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  error: {
    ...text,
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    color: 'var(--color-red)'
  },
  sets: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  // Lines the pair names up with the steppers of `SetScore`: same inset, label width and gap.
  headings: {
    containerType: 'inline-size',
    fontSize: 'var(--font-size-16)',
    paddingInline: 'calc(var(--space-12) + var(--border-width-sm))'
  },
  headingRow: { display: 'flex', alignItems: 'flex-start', gap: 'var(--space-10)' },
  headingSpace: {
    flexShrink: 0,
    width: 'var(--space-40)',
    display: { default: 'block', [NARROW]: 'none' }
  },
  pairHeading: {
    display: 'flex',
    flex: '1 1 0',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 'var(--space-6)',
    minWidth: 0
  },
  avatars: { display: 'flex', gap: 'var(--space-4)' },
  pairName: {
    ...text,
    maxWidth: '100%',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    textAlign: 'center'
  },
  stopped: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 'var(--space-12)',
    paddingInline: 'var(--space-12)'
  },
  stoppedLabel: {
    ...text,
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    color: 'var(--color-muted)'
  },
  addThird: { alignSelf: 'flex-start' },
  meaning: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', minWidth: 0 },
  offsets: { display: 'flex', flexDirection: 'column', gap: 'var(--space-8)' },
  offsetLabel: {
    ...text,
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  offsetChips: { display: 'flex', flexWrap: 'wrap', gap: 'var(--space-8)' },
  status: { ...text, fontSize: 'var(--font-size-14)', textAlign: 'center' },
  statusError: { fontWeight: 'var(--font-weight-semibold)', color: 'var(--color-red)' },
  // MatchResultRankedBlocked.
  blocked: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    alignItems: 'start',
    gap: 'var(--space-12)',
    color: 'var(--color-amber)',
    backgroundColor: 'var(--color-amber-soft)',
    borderRadius: 'var(--radius-18)',
    padding: 'var(--space-16)'
  },
  blockedCopy: { display: 'grid', gap: 'var(--space-8)' },
  outcomeIcon: {
    display: 'grid',
    placeItems: 'center',
    width: 'calc(var(--space-16) * 2)',
    aspectRatio: '1',
    borderRadius: 'var(--radius-20)',
    backgroundColor: 'var(--color-surface)'
  }
});
