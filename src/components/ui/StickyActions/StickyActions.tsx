import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ComponentProps, ReactNode } from 'react';
import { styles } from './sticky-actions.styles';

type StickyActionsProps = Omit<ComponentProps<'div'>, 'className' | 'style'> & {
  /** `footer` where the bar closes a page or form section. */
  as?: 'div' | 'footer';
  /** Note above the actions. */
  helper?: ReactNode;
  /** `row` places a pair side by side; size the buttons with their own `xstyle`. */
  layout?: 'stack' | 'row';
  /** Layout only: margins that bleed the bar past a page gutter. */
  xstyle?: StyleXStyles;
};

export function StickyActions({
  as: Element = 'div',
  helper,
  layout = 'stack',
  xstyle,
  children,
  ...props
}: StickyActionsProps) {
  return (
    <Element {...props} {...stylex.props(styles.bar, styles[layout], xstyle)}>
      {helper && <p {...stylex.props(styles.helper)}>{helper}</p>}
      {children}
    </Element>
  );
}
