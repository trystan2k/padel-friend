import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { controlStyles } from '../control.styles';
import { styles } from './select-field.styles';

type SelectFieldProps = Omit<ComponentProps<'select'>, 'className' | 'style' | 'id'> & {
  label: ReactNode;
  /** Layout only. */
  xstyle?: StyleXStyles;
};

/** A labelled native select, boxed like `TextField`; phones show their own picker. */
export function SelectField({ label, xstyle, children, ...props }: SelectFieldProps) {
  const id = useId();
  return (
    <div {...stylex.props(styles.root, xstyle)}>
      <label htmlFor={id} {...stylex.props(styles.label)}>
        {label}
      </label>
      <select
        {...props}
        id={id}
        {...stylex.props(
          controlStyles.field,
          controlStyles.size,
          controlStyles.focusRing,
          styles.select,
          props['aria-invalid'] ? controlStyles.fieldInvalid : null
        )}
      >
        {children}
      </select>
    </div>
  );
}
