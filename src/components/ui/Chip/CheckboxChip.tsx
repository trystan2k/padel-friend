import { Checkbox } from '@base-ui/react/checkbox';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { controlStyles } from '../control.styles';
import { styles } from './chip.styles';

type CheckboxChipProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  name?: string;
  value?: string;
  disabled?: boolean;
  children: ReactNode;
  /** Layout only: margins, grid placement, flex sizing. */
  xstyle?: StyleXStyles;
};

export function CheckboxChip({ children, xstyle, ...props }: CheckboxChipProps) {
  return (
    <Checkbox.Root {...props} {...stylex.props(styles.chip, controlStyles.focusRing, xstyle)}>
      {children}
    </Checkbox.Root>
  );
}
