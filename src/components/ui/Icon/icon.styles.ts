import * as stylex from '@stylexjs/stylex';

// Icons fill the slot their parent sizes. The brand mark is Pencil's "G" text glyph (frame ideKA).
export const styles = stylex.create({
  svg: { display: 'block', width: '100%', height: '100%' },
  google: {
    color: 'var(--color-google)',
    fontFamily: 'var(--font-family-body)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 1
  }
});
