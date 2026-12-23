import * as stylex from '@stylexjs/stylex';

// Shell of the public pages (homepage, privacy policy): a full-height page whose header and content
// share one centred 480px column with 24px rails.
export const publicPageStyles = stylex.create({
  page: {
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    minHeight: '100dvh',
    width: '100%'
  },
  column: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 12)',
    marginInline: 'auto'
  },
  rails: {
    paddingLeft: 'max(var(--space-24), env(safe-area-inset-left, 0px))',
    paddingRight: 'max(var(--space-24), env(safe-area-inset-right, 0px))'
  }
});
