import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RadioChip } from '../../components/ui/Chip/RadioChip';
import { SegmentedControl } from '../../components/ui/SegmentedControl/SegmentedControl';
import type { MatchCreationOptions, MatchDraft } from './match-contracts';
import { createMatchStyles as s } from './create-match.styles';
import { ChoiceField } from './ChoiceField';
import { MatchDetailTextField } from './MatchDetailsForm';

type DraftChange = <K extends keyof MatchDraft>(key: K, value: MatchDraft[K]) => void;

const registrations = [
  'community_open',
  'invite_only'
] as const satisfies readonly MatchDraft['visibility'][];
// Frame Format presets: one group plays four players, so each preset is a real maximum registrations value.
const formatGroups = [1, 2, 3] as const;
const placesPerGroup = 4;
const customFormat = 'custom';

/**
 * Wizard step 2 controls (frame vAxZh) over the real draft fields: Format presets and the exact
 * Maximum registrations input are one field (maximumRegistrations); Registration is the draft
 * visibility; Level range chips and the minimum/maximum inputs are the level restriction and range.
 */
/** A range has to include the organizer's level; an organizer without one is not limited. */
export function excludesLevel(level: number | null | undefined, min: number, max: number): boolean {
  return level != null && (level < min || level > max);
}

export function MatchPlayersForm({
  value,
  change,
  levelDefaults,
  errors
}: {
  value: MatchDraft;
  change: DraftChange;
  levelDefaults: MatchCreationOptions['level_defaults'];
  errors: Record<string, string>;
}) {
  const { t, i18n } = useTranslation();
  const [customLevel, setCustomLevel] = useState(false);
  const [editingRange, setEditingRange] = useState(false);
  const rangeErrorId = useId();
  const suggested =
    levelDefaults?.min == null || levelDefaults.max == null
      ? null
      : { min: String(levelDefaults.min), max: String(levelDefaults.max) };
  const levelMode = !value.levelRestriction
    ? 'any'
    : !customLevel && suggested?.min === value.minLevel && suggested.max === value.maxLevel
      ? 'suggested'
      : 'custom';
  const level = levelDefaults?.level;
  const excluded =
    value.minLevel !== '' &&
    value.maxLevel !== '' &&
    excludesLevel(level, Number(value.minLevel), Number(value.maxLevel));
  // Either end can be the wrong one, so the range has one error. A half-typed number is not judged.
  const rangeError =
    errors.minLevel ?? (excluded && !editingRange ? 'levelExcludesOrganizer' : undefined);
  const rangeErrorProps = rangeError
    ? { invalid: true, describedBy: rangeErrorId }
    : { invalid: false };
  const formatValue =
    value.maximumRegistrations === ''
      ? customFormat
      : (formatGroups
          .find((groups) => String(groups * placesPerGroup) === value.maximumRegistrations)
          ?.toString() ?? customFormat);
  const rangeLabel = (min: string, max: string) =>
    `${Number(min).toFixed(1)}–${Number(max).toFixed(1)}`;

  return (
    <div {...stylex.props(s.fields)}>
      <ChoiceField legend={t('matchCreate.players.format')}>
        {(labelId) => (
          <SegmentedControl
            aria-labelledby={labelId}
            value={formatValue}
            options={formatGroups.map((groups) => ({
              value: String(groups),
              label: t('matchCreate.players.formatGroups', {
                count: groups,
                places: groups * placesPerGroup
              })
            }))}
            onValueChange={(next) =>
              change('maximumRegistrations', String(Number(next) * placesPerGroup))
            }
          />
        )}
      </ChoiceField>
      <MatchDetailTextField
        name="maximumRegistrations"
        type="number"
        value={value.maximumRegistrations}
        onChange={(next) => change('maximumRegistrations', next)}
        error={errors.maximumRegistrations}
        constraints={{ min: 1, step: 1 }}
      />
      <p {...stylex.props(s.muted)}>{t('matchCreate.players.formatHelp')}</p>
      <ChoiceField legend={t('matchCreate.players.registration')}>
        {(labelId) => (
          <SegmentedControl<MatchDraft['visibility']>
            aria-labelledby={labelId}
            value={value.visibility}
            options={registrations.map((visibility) => ({
              value: visibility,
              label: t(`matchCreate.players.registrationOptions.${visibility}`)
            }))}
            onValueChange={(next) => change('visibility', next)}
          />
        )}
      </ChoiceField>
      <p {...stylex.props(s.muted)}>
        {t(`matchCreate.players.registrationHelp.${value.visibility}`)}
      </p>
      <ChoiceField legend={t('matchCreate.players.levelRange')}>
        {(labelId) => (
          <RadioGroup
            aria-labelledby={labelId}
            value={levelMode}
            onValueChange={(next) => {
              if (next === 'any') {
                setCustomLevel(false);
                change('levelRestriction', false);
              } else if (next === 'suggested' && suggested) {
                setCustomLevel(false);
                change('levelRestriction', true);
                change('minLevel', suggested.min);
                change('maxLevel', suggested.max);
              } else {
                setCustomLevel(true);
                change('levelRestriction', true);
              }
            }}
            {...stylex.props(s.chips)}
          >
            <RadioChip value="any">{t('matchCreate.players.anyLevel')}</RadioChip>
            {suggested && (
              <RadioChip value="suggested">{rangeLabel(suggested.min, suggested.max)}</RadioChip>
            )}
            <RadioChip value="custom">{t('matchCreate.players.customRange')}</RadioChip>
          </RadioGroup>
        )}
      </ChoiceField>
      {value.levelRestriction && level != null && (
        <p {...stylex.props(s.muted)}>
          {t('matchCreate.players.levelRangeHelp', {
            level: new Intl.NumberFormat(i18n.resolvedLanguage ?? i18n.language, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 2
            }).format(level)
          })}
        </p>
      )}
      {value.levelRestriction && (
        <div
          {...stylex.props(s.levelRange)}
          onFocus={() => setEditingRange(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setEditingRange(false);
          }}
        >
          <div {...stylex.props(s.levels)}>
            <MatchDetailTextField
              name="minLevel"
              type="number"
              value={value.minLevel}
              onChange={(next) => change('minLevel', next)}
              {...rangeErrorProps}
              constraints={{ step: 0.5, min: 0, max: 7 }}
            />
            <MatchDetailTextField
              name="maxLevel"
              type="number"
              value={value.maxLevel}
              onChange={(next) => change('maxLevel', next)}
              {...rangeErrorProps}
              constraints={{ step: 0.5, min: 0, max: 7 }}
            />
          </div>
          {rangeError && (
            <span id={rangeErrorId} role="alert" {...stylex.props(s.fieldError)}>
              {t(`matchCreate.errors.${rangeError}`)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
