import * as stylex from '@stylexjs/stylex';
import { styles } from './stepper.styles';

type StepperProps = {
  /** 1-based. */
  current: number;
  total: number;
  /** The visible text, e.g. "Step 1 of 3 · Account". */
  label: string;
  /** Test hook on the progress bar. */
  'data-testid'?: string;
};

const stateOf = (step: number, current: number) =>
  step < current ? 'done' : step === current ? 'current' : 'todo';

/** The bars are decorative: the visible label carries the meaning. */
export function Stepper({ current, total, label, 'data-testid': testId }: StepperProps) {
  return (
    <div {...stylex.props(styles.stepper)}>
      <div data-testid={testId} aria-hidden="true" {...stylex.props(styles.progress)}>
        {Array.from({ length: total }, (_, index) => (
          <span
            key={index}
            data-step-state={stateOf(index + 1, current)}
            {...stylex.props(styles.step, index < current && styles.reached)}
          />
        ))}
      </div>
      <p aria-current="step" {...stylex.props(styles.label)}>
        {label}
      </p>
    </div>
  );
}
