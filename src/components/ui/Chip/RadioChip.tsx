import { Radio } from '@base-ui/react/radio';
import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { controlStyles } from '../control.styles';
import { styles } from './chip.styles';

/** A chip that is one radio of the caller's Base UI `RadioGroup`. */
export function RadioChip({ value, children }: { value: string; children: ReactNode }) {
  return (
    <Radio.Root value={value} {...stylex.props(styles.chip, controlStyles.focusRing)}>
      {children}
    </Radio.Root>
  );
}
