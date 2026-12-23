import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckboxChip } from '../../components/ui/Chip/CheckboxChip';
import {
  PLAYING_DAYS,
  PLAYING_TIMES,
  toggleChoice,
  type PlayingDay,
  type PlayingTime
} from './player-availability';
import { chips, profileEdit } from './profile-edit.styles';
import { onboardingStyles } from './player-onboarding.styles';

type Props = {
  days: readonly PlayingDay[] | null;
  times: readonly PlayingTime[] | null;
  onDaysChange: (next: PlayingDay[] | null) => void;
  onTimesChange: (next: PlayingTime[] | null) => void;
  disabled?: boolean;
  /** Visible help above the groups (onboarding). Without it the help is for screen readers only. */
  help?: string;
  daysLegend?: string;
  timesLegend?: string;
};

/**
 * Optional, independent playing-day and time-of-day preferences: two rows of equal-width pills with
 * short day names (frames VpcMM, xlgw8, PdRtP). No selection means "not provided" (null), never an
 * error. Shared by onboarding and profile edit.
 */
export function AvailabilityFields({
  days,
  times,
  onDaysChange,
  onTimesChange,
  disabled = false,
  help,
  daysLegend,
  timesLegend
}: Props) {
  const { t } = useTranslation();
  const helpId = useId();
  const legendStyle = help === undefined ? undefined : onboardingStyles.legend;
  return (
    <>
      <p id={helpId} {...stylex.props(help === undefined ? chips.srOnly : onboardingStyles.helper)}>
        {help ?? t('profile.availabilityHelp')}
      </p>
      <PillGroup
        legend={daysLegend ?? t('profile.preferredDays')}
        legendStyle={legendStyle}
        helpId={helpId}
        name="preferred-playing-days"
        options={PLAYING_DAYS.map((value) => ({
          value,
          short: t(`profile.availabilityDaysShort.${value}`),
          label: t(`profile.availabilityDays.${value}`),
          checked: days?.includes(value) ?? false
        }))}
        disabled={disabled}
        onToggle={(value, checked) =>
          onDaysChange(toggleChoice(days, PLAYING_DAYS, value, checked))
        }
      />
      <PillGroup
        legend={timesLegend ?? t('profile.preferredTimes')}
        legendStyle={legendStyle}
        helpId={helpId}
        name="preferred-playing-times"
        options={PLAYING_TIMES.map((value) => ({
          value,
          short: t(`profile.availabilityTimes.${value}`),
          label: t(`profile.availabilityTimes.${value}`),
          checked: times?.includes(value) ?? false
        }))}
        disabled={disabled}
        onToggle={(value, checked) =>
          onTimesChange(toggleChoice(times, PLAYING_TIMES, value, checked))
        }
      />
    </>
  );
}

function PillGroup<T extends string>({
  legend,
  legendStyle,
  helpId,
  name,
  options,
  disabled,
  onToggle
}: {
  legend: string;
  legendStyle?: StyleXStyles;
  helpId: string;
  name: string;
  options: { value: T; short: string; label: string; checked: boolean }[];
  disabled: boolean;
  onToggle: (value: T, checked: boolean) => void;
}) {
  return (
    <fieldset aria-describedby={helpId} {...stylex.props(profileEdit.subgroup)}>
      <legend {...stylex.props(profileEdit.legend, legendStyle)}>{legend}</legend>
      <div {...stylex.props(chips.row)}>
        {options.map(({ value, short, label, checked }) => (
          <CheckboxChip
            key={value}
            name={name}
            value={value}
            checked={checked}
            disabled={disabled}
            onCheckedChange={(next) => onToggle(value, next)}
            xstyle={chips.pill}
          >
            <span aria-hidden="true">{short}</span>
            <span {...stylex.props(chips.srOnly)}>{label}</span>
          </CheckboxChip>
        ))}
      </div>
    </fieldset>
  );
}
