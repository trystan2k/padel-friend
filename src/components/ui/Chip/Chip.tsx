import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ComponentProps } from 'react';
import { controlStyles } from '../control.styles';
import { styles } from './chip.styles';

type ChipProps = Omit<ComponentProps<'button'>, 'className' | 'style'> & {
  /** Visual state only: the caller also sets `aria-pressed` or `aria-current`. */
  selected: boolean;
  /** Layout only: margins, grid placement, flex sizing. */
  xstyle?: StyleXStyles;
};

export function Chip({ selected, xstyle, type = 'button', ...props }: ChipProps) {
  return (
    <button
      {...props}
      type={type}
      {...stylex.props(styles.chip, controlStyles.focusRing, selected && styles.selected, xstyle)}
    />
  );
}
