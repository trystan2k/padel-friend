import * as stylex from '@stylexjs/stylex';
import { useId, type ReactNode, type Ref } from 'react';
import { TextField, type TextFieldProps } from './TextField';
import { styles } from './text-area-field.styles';

type TextAreaFieldProps = Pick<
  TextFieldProps,
  | 'label'
  | 'labelNote'
  | 'placeholder'
  | 'error'
  | 'id'
  | 'disabled'
  | 'required'
  | 'maxLength'
  | 'aria-describedby'
  | 'xstyle'
> & {
  value: string;
  onValueChange: (value: string) => void;
  helper?: ReactNode;
  /** Characters used, at the end of the helper line. Needs `maxLength`. */
  counter?: boolean;
  /** Starts with room for three lines; else it starts as one line. Both grow with the text. */
  tall?: boolean;
  textareaRef?: Ref<HTMLTextAreaElement>;
};

/** The Text input field (frame fCuqO) over a textarea, for notes and reasons. */
export function TextAreaField({
  value,
  onValueChange,
  helper,
  counter = false,
  tall = false,
  textareaRef,
  maxLength,
  id,
  xstyle,
  ...props
}: TextAreaFieldProps) {
  const generatedId = useId();
  return (
    <TextField
      {...props}
      id={id ?? generatedId}
      value={value}
      maxLength={maxLength}
      onValueChange={(next) => onValueChange(next)}
      render={<textarea ref={textareaRef} rows={tall ? 3 : 1} />}
      xstyle={[styles.textarea, tall && styles.tall, xstyle]}
      helper={
        counter ? (
          <span {...stylex.props(styles.helperRow)}>
            <span>{helper}</span>
            <span {...stylex.props(styles.counter)}>
              {value.length} / {maxLength}
            </span>
          </span>
        ) : (
          helper
        )
      }
    />
  );
}
