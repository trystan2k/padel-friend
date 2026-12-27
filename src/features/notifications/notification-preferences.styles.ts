import * as stylex from '@stylexjs/stylex';

// Frame y8ErQ: 8/20/24 content inset, 24px between groups, 12px heading to card.
export const preferenceStyles = stylex.create({
  page: {
    minHeight: '100%',
    color: 'var(--color-text)',
    backgroundColor: 'var(--color-bg)',
    fontFamily: 'var(--font-family-body)'
  },
  panel: {
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto',
    minWidth: 0
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-24)',
    minWidth: 0,
    paddingInline: 'var(--space-20)',
    paddingBlockStart: 'var(--space-8)',
    paddingBlockEnd: 'var(--space-24)'
  },
  group: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    minWidth: 0
  },
  note: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere'
  },
  footer: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere'
  }
});
