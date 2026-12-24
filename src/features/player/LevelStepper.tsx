import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { controlStyles } from '../../components/ui/control.styles';
import { Icon } from '../../components/ui/Icon/Icon';
import { onboardingStyles as styles } from './player-onboarding.styles';
import { LEVEL_STEP, MAX_LEVEL, MIN_LEVEL } from './rating-config';

/** Moves by one step in whole tenths, so repeated presses never drift. */
function stepLevel(level: number, direction: 1 | -1) {
  const tenths = Math.round(level * 10) + direction * Math.round(LEVEL_STEP * 10);
  return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, tenths / 10)).toFixed(1);
}

type Props = {
  /** The current level, already clamped to the scale. */
  level: number;
  onChange: (next: string) => void;
  disabled?: boolean;
  /** The readout between the two buttons. */
  children: ReactNode;
};

/** Round − / + buttons around the level value (frame PdRtP). */
export function LevelStepper({ level, onChange, disabled = false, children }: Props) {
  const { t } = useTranslation();
  const button = (direction: 1 | -1) => {
    const atLimit = direction === 1 ? level >= MAX_LEVEL : level <= MIN_LEVEL;
    return (
      <button
        type="button"
        aria-label={t(direction === 1 ? 'onboarding.levelIncrease' : 'onboarding.levelDecrease')}
        // Stays focusable at a limit, so keyboard focus is not lost on the last step.
        aria-disabled={atLimit || undefined}
        disabled={disabled}
        onClick={() => {
          if (!atLimit) onChange(stepLevel(level, direction));
        }}
        {...stylex.props(styles.stepButton, controlStyles.focusRing)}
      >
        <span {...stylex.props(styles.stepIcon)}>
          <Icon name={direction === 1 ? 'plus' : 'minus'} />
        </span>
      </button>
    );
  };
  return (
    <div {...stylex.props(styles.stepper)}>
      {button(-1)}
      {children}
      {button(1)}
    </div>
  );
}
