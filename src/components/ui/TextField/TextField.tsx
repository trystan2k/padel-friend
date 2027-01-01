import { Button } from '@base-ui/react/button';
import { Field } from '@base-ui/react/field';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { controlStyles } from '../control.styles';
import { styles as fieldLabelStyles } from '../FieldLabel/field-label.styles';
import { styles } from './text-field.styles';

export type TextFieldProps = Omit<ComponentProps<typeof Field.Control>, 'children' | 'size'> & {
  label: ReactNode;
  /** Keeps the label for assistive technology only, e.g. on search fields. */
  hideLabel?: boolean;
  /** Decorative glyph before the value. */
  leadingIcon?: ReactNode;
  /** `lg` is the 20px search glyph with a 10px gap. */
  leadingIconSize?: 'md' | 'lg';
  /** Icon button after the value; `label` is its accessible name. */
  trailingAction?: { label: string; icon: ReactNode; onClick: () => void; pressed?: boolean };
  helper?: ReactNode;
  error?: ReactNode;
  /** Applies to the input or textarea itself, for layout only. */
  xstyle?: StyleXStyles;
};

export function TextField({
  label,
  hideLabel,
  leadingIcon,
  leadingIconSize = 'md',
  trailingAction,
  helper,
  error,
  id,
  className,
  style,
  'aria-describedby': describedBy,
  'aria-invalid': callerInvalid,
  xstyle,
  ...controlProps
}: TextFieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const helperId = `${controlId}-helper`;
  const errorId = `${controlId}-error`;
  const description = [describedBy, helper ? helperId : undefined, error ? errorId : undefined]
    .filter(Boolean)
    .join(' ');
  const invalid = Boolean(error) || Boolean(callerInvalid && callerInvalid !== 'false');
  const {
    className: stylexClassName,
    style: stylexStyle,
    ...stylexProps
  } = stylex.props(
    stylex.defaultMarker(),
    styles.input,
    controlStyles.ringedByWrapper,
    Boolean(leadingIcon) && styles.inputAfterIcon,
    Boolean(leadingIcon) && leadingIconSize === 'lg' && styles.inputAfterLargeIcon,
    Boolean(trailingAction) && styles.inputBeforeAction,
    xstyle
  );
  const mergedClassName =
    typeof className === 'function'
      ? (state: Parameters<typeof className>[0]) =>
          [stylexClassName, className(state)].filter(Boolean).join(' ')
      : [stylexClassName, className].filter(Boolean).join(' ');
  const mergedStyle =
    typeof style === 'function'
      ? (state: Parameters<typeof style>[0]) => ({ ...stylexStyle, ...style(state) })
      : { ...stylexStyle, ...style };

  const control = (
    <Field.Control
      {...stylexProps}
      {...controlProps}
      id={controlId}
      aria-invalid={error ? true : callerInvalid}
      aria-describedby={description || undefined}
      className={mergedClassName}
      style={mergedStyle}
    />
  );

  return (
    <Field.Root invalid={invalid} {...stylex.props(styles.root)}>
      <Field.Label
        htmlFor={controlId}
        {...stylex.props(fieldLabelStyles.label, hideLabel && styles.hiddenLabel)}
      >
        {label}
      </Field.Label>
      <div
        {...stylex.props(
          controlStyles.field,
          styles.control,
          controlStyles.size,
          controlStyles.focusRingWithin,
          invalid && controlStyles.fieldInvalid
        )}
      >
        {leadingIcon && (
          <span
            aria-hidden="true"
            {...stylex.props(
              styles.leadingIcon,
              leadingIconSize === 'lg' && styles.leadingIconLarge
            )}
          >
            {leadingIcon}
          </span>
        )}
        {control}
        {trailingAction && (
          <Button
            type="button"
            aria-label={trailingAction.label}
            aria-pressed={trailingAction.pressed}
            disabled={controlProps.disabled}
            onClick={trailingAction.onClick}
            {...stylex.props(styles.trailingAction, controlStyles.focusRing)}
          >
            <span aria-hidden="true" {...stylex.props(styles.trailingIcon)}>
              {trailingAction.icon}
            </span>
          </Button>
        )}
      </div>
      {helper && (
        <Field.Description id={helperId} {...stylex.props(styles.helper)}>
          {helper}
        </Field.Description>
      )}
      {error && (
        <Field.Error id={errorId} match role="alert" {...stylex.props(styles.error)}>
          {error}
        </Field.Error>
      )}
    </Field.Root>
  );
}
