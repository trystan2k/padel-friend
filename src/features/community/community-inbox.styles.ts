import * as stylex from '@stylexjs/stylex';

// Frame cFaza: 15px message text, 13px note and time.
export const inboxStyles = stylex.create({
  section: { display: 'grid', gap: 'var(--space-12)', width: '100%' },
  body: {
    margin: 0,
    fontSize: 'var(--font-size-15)',
    lineHeight: 'var(--font-line-height-body)',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere'
  },
  notice: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    lineHeight: 'var(--font-line-height-comfortable)'
  }
});
