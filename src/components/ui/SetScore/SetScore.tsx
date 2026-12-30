import { NumberField } from '@base-ui/react/number-field';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useId, useImperativeHandle, useRef, type Ref } from 'react';
import { controlStyles } from '../control.styles';
import { Icon } from '../Icon/Icon';
import { textLinkProps } from '../TextLink/TextLink';
import { styles } from './set-score.styles';

export type SetScorePair = {
  key: string;
  /** The pair, shown above its stepper only where the two steppers do not fit side by side. */
  name: string;
  value: number;
  onChange: (value: number) => void;
  /** Names the field: pair and set. */
  label: string;
  /** Names the plus button: pair and set. */
  addLabel: string;
  /** Names the minus button: pair and set. */
  removeLabel: string;
};

export type SetScoreHandle = { focus: () => void };

type SetScoreProps = {
  /** Such as "Set 1". */
  label: string;
  pairs: readonly [SetScorePair, SetScorePair];
  /** Marks the set invalid and says why. */
  error?: string | null;
  /** Shown with `error`, such as "We stopped here". */
  errorAction?: { label: string; onClick: () => void };
  /** Focus has left the whole set, not only moved inside it. */
  onBlur?: () => void;
  /** `focus()` goes to the first field. */
  ref?: Ref<SetScoreHandle>;
  xstyle?: StyleXStyles;
};

/** Frame u0j1tz: the games of one set, a number stepper for each pair. */
export function SetScore({ label, pairs, error, errorAction, onBlur, ref, xstyle }: SetScoreProps) {
  const labelId = useId();
  const errorId = useId();
  const firstInput = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => firstInput.current?.focus() }), []);
  const invalid = Boolean(error);
  return (
    <fieldset
      aria-labelledby={labelId}
      {...stylex.props(styles.root, invalid && styles.invalid, xstyle)}
    >
      {/* Focus events bubble here from every control of the set. */}
      <div
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) onBlur?.();
        }}
      >
        <div {...stylex.props(styles.row)}>
          <span id={labelId} {...stylex.props(styles.label)}>
            {label}
          </span>
          {pairs.map((pair, index) => (
            <NumberField.Root
              key={pair.key}
              min={0}
              max={7}
              step={1}
              value={pair.value}
              onValueChange={(value) => pair.onChange(value ?? 0)}
              {...stylex.props(styles.stepper)}
            >
              {/* The field and buttons already say the pair. */}
              <span aria-hidden="true" {...stylex.props(styles.pairName)}>
                {pair.name}
              </span>
              <NumberField.Group {...stylex.props(styles.group)}>
                <NumberField.Decrement
                  aria-label={pair.removeLabel}
                  {...stylex.props(styles.button, controlStyles.focusRing)}
                >
                  <span {...stylex.props(styles.icon)}>
                    <Icon name="minus" />
                  </span>
                </NumberField.Decrement>
                <NumberField.Input
                  ref={index === 0 ? firstInput : undefined}
                  aria-label={pair.label}
                  aria-invalid={invalid || undefined}
                  aria-describedby={invalid ? errorId : undefined}
                  {...stylex.props(
                    styles.games,
                    // A wrong set has no winner yet, so neither number steps back.
                    !invalid && pair.value < pairs[1 - index]!.value && styles.behind,
                    controlStyles.focusRing
                  )}
                />
                <NumberField.Increment
                  aria-label={pair.addLabel}
                  {...stylex.props(styles.button, controlStyles.focusRing)}
                >
                  <span {...stylex.props(styles.icon)}>
                    <Icon name="plus" />
                  </span>
                </NumberField.Increment>
              </NumberField.Group>
            </NumberField.Root>
          ))}
        </div>
        {/* Stays mounted, so a message that appears is announced. */}
        <div aria-live="polite">
          {error && (
            <p id={errorId} {...stylex.props(styles.error)}>
              <span aria-hidden="true" {...stylex.props(styles.errorIcon)}>
                <Icon name="circle-alert" />
              </span>
              <span {...stylex.props(styles.errorText)}>{error}</span>
            </p>
          )}
        </div>
        {error && errorAction && (
          <button type="button" {...textLinkProps(styles.action)} onClick={errorAction.onClick}>
            {errorAction.label}
          </button>
        )}
      </div>
    </fieldset>
  );
}
