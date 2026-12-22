import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { Ref } from 'react';
import { controlStyles } from '../control.styles';
import { styles } from './segmented-control.styles';

export type SegmentOption<T extends string> = { value: T; label: string; disabled?: boolean };

type SegmentedControlProps<T extends string> = {
  /** `null`, or a value no option has, leaves every segment unchecked. */
  value: T | null;
  options: readonly SegmentOption<T>[];
  onValueChange: (value: T) => void;
  'aria-labelledby': string;
  'aria-describedby'?: string;
  id?: string;
  /** Field name of the hidden native inputs. */
  name?: string;
  /** Needed even inside a disabled `fieldset`: the radios are not native controls. */
  disabled?: boolean;
  /** For moving focus to the group on a validation error. */
  firstOptionRef?: Ref<HTMLElement>;
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
};

export function SegmentedControl<T extends string>({
  value,
  options,
  onValueChange,
  firstOptionRef,
  xstyle,
  ...props
}: SegmentedControlProps<T>) {
  return (
    <RadioGroup
      {...props}
      value={value}
      onValueChange={(next) => {
        const option = options.find((candidate) => candidate.value === next);
        if (option) onValueChange(option.value);
      }}
      {...stylex.props(styles.track, xstyle)}
    >
      {options.map((option, index) => (
        <Radio.Root
          key={option.value}
          ref={index === 0 ? firstOptionRef : undefined}
          value={option.value}
          disabled={option.disabled}
          aria-describedby={props['aria-describedby']}
          {...stylex.props(styles.segment, controlStyles.focusRing)}
        >
          {option.label}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
