import * as stylex from '@stylexjs/stylex';

const gutterStart = 'max(var(--space-24), env(safe-area-inset-left, 0px))';
const gutterEnd = 'max(var(--space-24), env(safe-area-inset-right, 0px))';

// Clubhouse match lists (frames ENn8Q, kYI9H): 24px gutter, 24px between groups, 12px from a
// heading to its cards. Header, page head and cards have their own styles.
export const matchListStyles = stylex.create({
  page: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 16)',
    marginInline: 'auto',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    overflowWrap: 'anywhere'
  },
  // The chip row scrolls to the screen edges; with its own 8px block padding this draws the frame's
  // 12px above the chips.
  filters: { display: 'grid', paddingBlockStart: 'var(--space-4)' },
  // A `fieldset` without its default box.
  chipGutter: {
    margin: 0,
    borderWidth: 0,
    paddingInlineStart: gutterStart,
    paddingInlineEnd: gutterEnd,
    scrollPaddingInlineStart: gutterStart,
    scrollPaddingInlineEnd: gutterEnd
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-24)',
    paddingInlineStart: gutterStart,
    paddingInlineEnd: gutterEnd,
    paddingBlockStart: 'var(--space-20)',
    paddingBlockEnd: 'var(--space-32)'
  },
  // 8px of the chip row's padding and these 16px draw the frame's 24px.
  afterFilters: { paddingBlockStart: 'var(--space-16)' },
  // My matches and Past (frames uePpj and w25dY) have 24px below the page views.
  headGap: { paddingBlockStart: 'var(--space-24)' },
  // The live region around a `Notice`.
  status: { display: 'grid' },
  group: { display: 'flex', flexDirection: 'column', gap: 'var(--space-12)' },
  // `MatchCompetitionBadge`.
  chips: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 'var(--space-6)',
    alignItems: 'center',
    margin: 0
  },
  chipNote: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  meta: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)'
  }
});
