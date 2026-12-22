import * as stylex from '@stylexjs/stylex';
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

const profileEditFieldset = profileEdit.subgroup;
const profileEditLegend = profileEdit.legend;
import { ui } from './player-ui.styles';
import { onboardingStyles as styles } from './player-onboarding.styles';

type Props = {
  days: readonly PlayingDay[] | null;
  times: readonly PlayingTime[] | null;
  onDaysChange: (next: PlayingDay[] | null) => void;
  onTimesChange: (next: PlayingTime[] | null) => void;
  disabled?: boolean;
  onboarding?: boolean;
  /** Profile edit presentation: equal-width pills with short day names (frames VpcMM/xlgw8). */
  pills?: boolean;
};

/**
 * Optional, independent playing-day and time-of-day preferences. Two checkbox groups; no
 * selection means "not provided" (null), never an error. Shared by onboarding and profile edit.
 */
export function AvailabilityFields({
  days,
  times,
  onDaysChange,
  onTimesChange,
  disabled = false,
  onboarding = false,
  pills = false
}: Props) {
  const { t } = useTranslation();
  const helpId = useId();
  if (pills)
    return (
      <>
        <p id={helpId} {...stylex.props(chips.srOnly)}>
          {t('profile.availabilityHelp')}
        </p>
        <PillGroup
          legend={t('profile.preferredDays')}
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
          legend={t('profile.preferredTimes')}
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
  return (
    <div {...stylex.props(ui.availabilityGroups)}>
      <p id={helpId} {...stylex.props(ui.muted)}>
        {t('profile.availabilityHelp')}
      </p>
      <fieldset aria-describedby={helpId} {...stylex.props(ui.fieldset, ui.bareFieldset)}>
        <legend {...stylex.props(ui.label, onboarding && styles.label)}>
          {t('profile.availabilityDaysLegend')}
        </legend>
        <div {...stylex.props(ui.availabilityChoices)}>
          {PLAYING_DAYS.map((value) => (
            <CheckboxChip
              key={value}
              name="preferred-playing-days"
              value={value}
              checked={days?.includes(value) ?? false}
              disabled={disabled}
              onCheckedChange={(checked) =>
                onDaysChange(toggleChoice(days, PLAYING_DAYS, value, checked))
              }
            >
              {t(`profile.availabilityDays.${value}`)}
            </CheckboxChip>
          ))}
        </div>
      </fieldset>
      <fieldset aria-describedby={helpId} {...stylex.props(ui.fieldset, ui.bareFieldset)}>
        <legend {...stylex.props(ui.label, onboarding && styles.label)}>
          {t('profile.availabilityTimesLegend')}
        </legend>
        <div {...stylex.props(ui.availabilityChoices)}>
          {PLAYING_TIMES.map((value) => (
            <CheckboxChip
              key={value}
              name="preferred-playing-times"
              value={value}
              checked={times?.includes(value) ?? false}
              disabled={disabled}
              onCheckedChange={(checked) =>
                onTimesChange(toggleChoice(times, PLAYING_TIMES, value, checked))
              }
            >
              {t(`profile.availabilityTimes.${value}`)}
            </CheckboxChip>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

function PillGroup<T extends string>({
  legend,
  helpId,
  name,
  options,
  disabled,
  onToggle
}: {
  legend: string;
  helpId: string;
  name: string;
  options: { value: T; short: string; label: string; checked: boolean }[];
  disabled: boolean;
  onToggle: (value: T, checked: boolean) => void;
}) {
  return (
    <fieldset aria-describedby={helpId} {...stylex.props(profileEditFieldset)}>
      <legend {...stylex.props(profileEditLegend)}>{legend}</legend>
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
