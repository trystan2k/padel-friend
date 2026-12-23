import * as stylex from '@stylexjs/stylex';

// Pencil `scroll: top` / `scroll: scrolled` variants of the App header and Top bar. Only the hairline
// and shadow change; the border width is constant, so sticking never shifts the layout. Layered
// above page content, below the tab bar (5), menus (10) and scrims and sheets (20+).
export const stickyHeaderStyles = stylex.create({
  header: {
    position: 'sticky',
    insetBlockStart: 0,
    zIndex: 3,
    backgroundColor: 'var(--color-bg)',
    borderBlockEndWidth: 'var(--border-width-sm)',
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: 'transparent',
    transitionProperty: 'border-color, box-shadow',
    transitionDuration: { default: '150ms', '@media (prefers-reduced-motion: reduce)': '0s' }
  },
  scrolled: {
    borderBlockEndColor: 'var(--color-hairline)',
    boxShadow: 'var(--shadow-popover)'
  }
});
