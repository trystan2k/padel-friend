import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { useId, useState, type HTMLInputTypeAttribute, type InputHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { RadioChip } from '../../components/ui/Chip/RadioChip';
import { controlStyles } from '../../components/ui/control.styles';
import { SegmentedControl } from '../../components/ui/SegmentedControl/SegmentedControl';
import { TextField } from '../../components/ui/TextField/TextField';
import type { MatchCreationOptions, MatchDraft } from './match-contracts';
import { createMatchStyles as s } from './create-match.styles';
import { matchEditStyles as edit } from './match-edit.styles';
import { ChoiceField } from './ChoiceField';
import { MatchCompetitionField } from './MatchCompetitionField';
import { matchDatePresets } from './match-date-presets';
import type { MatchCompetitionState } from './match-league-selection';

type DetailField =
  | 'date'
  | 'startTime'
  | 'venueName'
  | 'mapsUrl'
  | 'courtNotes'
  | 'duration'
  | 'notes'
  | 'minLevel'
  | 'maxLevel'
  | 'price'
  | 'paymentNote'
  | 'maximumRegistrations'
  | 'cutoff';
type DraftChange = <K extends keyof MatchDraft>(key: K, value: MatchDraft[K]) => void;

const eventTypes = ['friendly', 'competitive'] as const satisfies readonly MatchDraft['type'][];
const currencies = ['BRL', 'USD', 'EUR'] as const satisfies readonly MatchDraft['currency'][];

export function MatchDetailTextField({
  name,
  value,
  onChange,
  error,
  type = 'text',
  constraints = {},
  placeholder,
  invalid,
  describedBy
}: {
  name: DetailField | 'startsAt';
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: HTMLInputTypeAttribute;
  constraints?: Pick<InputHTMLAttributes<HTMLInputElement>, 'min' | 'max' | 'step'>;
  placeholder?: string;
  /** For an error shown outside the field, shared with other fields. */
  invalid?: boolean;
  describedBy?: string;
}) {
  const { t } = useTranslation();
  return (
    <TextField
      label={t(`matchCreate.fields.${name}`)}
      placeholder={placeholder}
      type={type}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error ? t(`matchCreate.errors.${error}`) : undefined}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      xstyle={s.textFieldScroll}
      {...constraints}
    />
  );
}
export function MatchDetailCurrencyField({
  value,
  onChange,
  error,
  fieldStyle,
  inputStyle
}: {
  value: MatchDraft['currency'];
  onChange: (value: MatchDraft['currency']) => void;
  error?: string;
  fieldStyle?: stylex.StyleXStyles;
  inputStyle?: stylex.StyleXStyles;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <label {...stylex.props(fieldStyle ? edit.sharedField : s.field, fieldStyle)}>
      {t('matchCreate.fields.currency')}
      <select
        {...stylex.props(
          inputStyle
            ? [
                controlStyles.field,
                controlStyles.size,
                controlStyles.focusRing,
                inputStyle,
                Boolean(error) && controlStyles.fieldInvalid
              ]
            : s.input
        )}
        value={value}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => {
          const selected = currencies.find((candidate) => candidate === event.currentTarget.value);
          if (selected) onChange(selected);
        }}
      >
        {currencies.map((currency) => (
          <option key={currency}>{currency}</option>
        ))}
      </select>
      {error && (
        <span id={`${id}-error`} role="alert" {...stylex.props(!fieldStyle && s.fieldError)}>
          {t(`matchCreate.errors.${error}`)}
        </span>
      )}
    </label>
  );
}

function fieldValue(value: MatchDraft, key: DetailField): string {
  return value[key];
}

export function MatchDetailsForm({
  value,
  change,
  options,
  errors,
  competition
}: {
  value: MatchDraft;
  change: DraftChange;
  options: MatchCreationOptions;
  errors: Record<string, string>;
  competition: MatchCompetitionState;
}) {
  const { t, i18n } = useTranslation();
  // Presets are relative to the moment the step mounts; the date input covers every other day.
  const [now] = useState(Date.now);
  const field = (
    key: DetailField,
    type: HTMLInputTypeAttribute = 'text',
    constraints: Pick<InputHTMLAttributes<HTMLInputElement>, 'min' | 'max' | 'step'> = {}
  ) => (
    <MatchDetailTextField
      key={key}
      name={key}
      type={type}
      value={fieldValue(value, key)}
      onChange={(next) => change(key, next)}
      error={errors[key]}
      constraints={constraints}
    />
  );
  const community = options.communities.find((item) => item.id === value.community_id);
  const datePresets = matchDatePresets(now, community?.timezone ?? 'UTC', i18n.language);

  return (
    <div {...stylex.props(s.fields)}>
      <label {...stylex.props(s.field)}>
        {t('matchCreate.fields.community')}
        <select
          {...stylex.props(s.input)}
          value={value.community_id}
          onChange={(event) => change('community_id', event.currentTarget.value)}
        >
          {options.communities.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <ChoiceField legend={t('matchCreate.fields.type')}>
        {(labelId) => (
          <SegmentedControl<MatchDraft['type']>
            aria-labelledby={labelId}
            value={value.type}
            options={eventTypes.map((type) => ({ value: type, label: t(`matches.type.${type}`) }))}
            onValueChange={(next) => change('type', next)}
          />
        )}
      </ChoiceField>
      {value.type === 'competitive' && (
        <MatchCompetitionField
          competition={competition}
          choice={value.competitionChoice}
          change={change}
          error={errors.competition}
        />
      )}
      {datePresets.length > 0 && (
        <ChoiceField legend={t('matchCreate.helpers.suggestedDays')}>
          {(labelId) => (
            <RadioGroup
              aria-labelledby={labelId}
              value={value.date}
              onValueChange={(next) => {
                const preset = datePresets.find((candidate) => candidate.date === next);
                if (preset) change('date', preset.date);
              }}
              {...stylex.props(s.chips)}
            >
              {datePresets.map((preset) => (
                <RadioChip key={preset.date} value={preset.date}>
                  {preset.label}
                </RadioChip>
              ))}
            </RadioGroup>
          )}
        </ChoiceField>
      )}
      {field('date', 'date')}
      <p {...stylex.props(s.muted)}>
        {t('matchCreate.fields.timezone')}: {community?.timezone ?? ''}
      </p>
      <div {...stylex.props(s.pair)}>
        {field('startTime', 'time')}
        {field('price', 'number', { min: 0, step: '0.01' })}
      </div>
      <MatchDetailCurrencyField
        value={value.currency}
        onChange={(next) => change('currency', next)}
        error={errors.currency}
      />
      <label {...stylex.props(s.field)}>
        {t('matchCreate.fields.savedVenue')}
        <select
          {...stylex.props(s.input)}
          value={value.savedVenue}
          onChange={(event) => change('savedVenue', event.currentTarget.value)}
        >
          <option value="">{t('matchCreate.helpers.optional')}</option>
          {options.saved_venues.map((venue) => (
            <option key={venue.id} value={venue.id}>
              {venue.name}
            </option>
          ))}
        </select>
      </label>
      {field('venueName')}
      {field('mapsUrl', 'url')}
      {field('courtNotes')}
      {field('duration', 'number', { min: 1, step: 1 })}
      {field('notes')}
      <label {...stylex.props(s.touchLabel)}>
        <input
          type="checkbox"
          {...stylex.props(s.check)}
          checked={value.courtBooked}
          onChange={(event) => change('courtBooked', event.currentTarget.checked)}
        />
        {t('matchCreate.fields.courtBooked')}
      </label>
      {field('paymentNote')}
      {field('cutoff', 'datetime-local')}
    </div>
  );
}
