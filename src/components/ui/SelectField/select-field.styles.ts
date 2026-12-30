import * as stylex from '@stylexjs/stylex';

// The label and value text of frame Ilxwe (TextField); the box comes from controlStyles.
export const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', minWidth: 0 },
  label: {
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-15)',
    fontWeight: 'var(--font-weight-semibold)'
  },
  select: {
    width: '100%',
    minWidth: 0,
    paddingInline: 'var(--space-12)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-family-body)',
    fontSize: 'var(--font-size-16)'
  }
});
