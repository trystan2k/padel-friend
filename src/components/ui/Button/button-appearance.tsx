import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { controlStyles } from '../control.styles';
import { styles } from './button.styles';

/** Appearance shared by `Button`, `ButtonLink` and `ButtonAnchor`. */
export type ButtonAppearance = {
  variant?: 'primary' | 'secondary' | 'ghost' | 'destructive' | 'destructiveSolid';
  size?: 'lg' | 'md' | 'sm';
  /** Decorative glyph before the label, usually an `Icon`. */
  leadingIcon?: ReactNode;
  /** Layout only: margins, grid placement, flex sizing. */
  xstyle?: StyleXStyles;
};

export function buttonProps({ variant = 'primary', size = 'lg', xstyle }: ButtonAppearance) {
  return stylex.props(styles.base, controlStyles.focusRing, styles[variant], styles[size], xstyle);
}

export function buttonContent({ size = 'lg', leadingIcon }: ButtonAppearance, children: ReactNode) {
  if (!leadingIcon) return children;
  return (
    <>
      <span aria-hidden="true" {...stylex.props(styles.icon, size === 'sm' && styles.iconSm)}>
        {leadingIcon}
      </span>
      {children}
    </>
  );
}
