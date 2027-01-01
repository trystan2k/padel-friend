import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { FieldLabel } from '../../components/ui/FieldLabel/FieldLabel';
import { Notice } from '../../components/ui/Notice/Notice';
import { SegmentedControl } from '../../components/ui/SegmentedControl/SegmentedControl';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { DateField } from '../../components/ui/TextField/DateField';
import { TextAreaField } from '../../components/ui/TextField/TextAreaField';
import { TextField } from '../../components/ui/TextField/TextField';
import {
  LEAGUE_DESCRIPTION_MAX,
  LEAGUE_MINIMUM_MATCHES_MAX,
  LEAGUE_MINIMUM_MATCHES_MIN,
  LEAGUE_NAME_MAX,
  type LeagueErrorCode
} from './league-contracts';
import {
  LEAGUE_FORM_FIELD_ORDER,
  leagueFormFieldForError,
  validateLeagueForm,
  type LeagueFormErrors,
  type LeagueFormField,
  type LeagueFormInput,
  type LeagueFormValues
} from './league-form';
import { useSeasonDays } from './league-hero-text';
import { styles } from './league-form.styles';
import { seasonLength, takesAn } from './season-length';

export type LeagueFormProps = {
  initialValues: LeagueFormValues;
  /** Community-local today (`YYYY-MM-DD`): the earliest allowed start date. */
  today: string;
  submitLabel: string;
  submittingLabel: string;
  /** Start date is exempt from the not-in-the-past rule when unchanged (edited Leagues). */
  originalStartDate?: string;
  /** Start/end mode/end can no longer change (League closed or referenced by events). */
  periodLocked?: boolean;
  /** Only the start date is frozen (an Active League has already started). */
  startLocked?: boolean;
  /** Under the fields, above the fixed actions. */
  footer?: ReactNode;
  /** Adds "Cancel" under the submit button. */
  onCancel?: () => void;
  /** Returns the server rejection, or null on success. */
  onSubmit: (input: LeagueFormInput) => Promise<LeagueErrorCode | null>;
};

const fieldId = (base: string, field: LeagueFormField) => `${base}-${field}`;

/** Long enough that a date being typed is not read out digit by digit. */
const ANNOUNCE_AFTER_MS = 1000;

/** The text once it stops changing; nothing for the text the page opened with. */
function useSettledText(text: string) {
  const [settled, setSettled] = useState('');
  const initial = useRef(text);
  useEffect(() => {
    if (text === initial.current) return undefined;
    initial.current = '';
    const timer = setTimeout(() => setSettled(text), ANNOUNCE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

export function LeagueForm({
  initialValues,
  today,
  submitLabel,
  submittingLabel,
  originalStartDate,
  periodLocked = false,
  startLocked = false,
  footer,
  onCancel,
  onSubmit
}: LeagueFormProps) {
  const { t } = useTranslation();
  const daysOf = useSeasonDays();
  const base = useId();
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<LeagueFormErrors>({});
  const [formError, setFormError] = useState<LeagueErrorCode | null>(null);
  const [busy, setBusy] = useState(false);
  // State lags behind a second tap in the same frame.
  const submitting = useRef(false);
  const [focusRequest, setFocusRequest] = useState<{
    field: LeagueFormField;
    nonce: number;
  } | null>(null);
  const formErrorRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!focusRequest) return;
    document.getElementById(fieldId(base, focusRequest.field))?.focus();
  }, [base, focusRequest]);
  useEffect(() => {
    if (formError) formErrorRef.current?.focus();
  }, [formError]);

  const update = <K extends keyof LeagueFormValues>(key: K, value: LeagueFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setFormError(null);
    if (key !== 'endMode')
      setErrors((current) => {
        const { [key]: _removed, ...rest } = current;
        return rest;
      });
  };
  const focusFirstInvalid = (found: LeagueFormErrors) => {
    const first = LEAGUE_FORM_FIELD_ORDER.find((field) => found[field]);
    if (first) setFocusRequest({ field: first, nonce: Date.now() });
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting.current) return;
    const result = validateLeagueForm(values, today, originalStartDate);
    setErrors(result.errors);
    setFormError(null);
    if (!result.input) {
      focusFirstInvalid(result.errors);
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const code = await onSubmit(result.input);
      if (!code) return;
      const mapped = leagueFormFieldForError(code);
      if (mapped) {
        const found = { [mapped.field]: mapped.key } satisfies LeagueFormErrors;
        setErrors(found);
        focusFirstInvalid(found);
      } else setFormError(code);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const shortDay = (day: string) => daysOf(today, day)[0]!;
  const errorText = (field: LeagueFormField) => {
    const key = errors[field];
    if (!key) return undefined;
    // "After {{date}}" names the start day; without one the start field has its own error.
    return t(`leagues.form.errors.${key}`, {
      date: values.startDate ? shortDay(values.startDate) : ''
    });
  };

  const fixed = values.endMode === 'fixed_date';
  const live = validateLeagueForm(values, today, originalStartDate).errors;
  // A locked period is a stored one: nothing left to fix.
  const datesHold = periodLocked || (!live.startDate && (!fixed || !live.endDate));
  const length = fixed && datesHold ? seasonLength(values.startDate, values.endDate) : null;
  const season = length
    ? t(`leagues.form.season.${length.unit}`, {
        count: length.count,
        context: takesAn(length.count) ? 'an' : undefined
      })
    : !fixed && datesHold && values.startDate
      ? t('leagues.form.season.open', { date: shortDay(values.startDate) })
      : '';
  const announcement = useSettledText(season);

  const lockReason = periodLocked
    ? t('leagues.form.periodLocked')
    : startLocked
      ? t('leagues.form.startLocked')
      : null;
  const endModeLabelId = `${base}-end-mode`;
  const lockedNoteId = `${base}-end-mode-note`;
  const lockReasonId = `${base}-lock-reason`;
  const endModeDescription = periodLocked ? `${lockedNoteId} ${lockReasonId}` : undefined;

  return (
    <form noValidate onSubmit={submit} {...stylex.props(styles.form)}>
      <div {...stylex.props(styles.content)}>
        <TextField
          id={fieldId(base, 'name')}
          label={t('leagues.form.nameLabel')}
          placeholder={t('leagues.form.namePlaceholder')}
          value={values.name}
          maxLength={LEAGUE_NAME_MAX * 2}
          autoComplete="off"
          required
          error={errorText('name')}
          onChange={(event) => update('name', event.target.value)}
        />
        <TextAreaField
          id={fieldId(base, 'description')}
          tall
          label={t('leagues.form.descriptionLabel')}
          labelNote={t('leagues.form.optional')}
          placeholder={t('leagues.form.descriptionPlaceholder')}
          value={values.description}
          maxLength={LEAGUE_DESCRIPTION_MAX * 2}
          error={errorText('description')}
          onValueChange={(value) => update('description', value)}
        />

        <div {...stylex.props(styles.group)}>
          {periodLocked ? (
            <FieldLabel id={endModeLabelId} note={t('leagues.form.locked')} noteId={lockedNoteId}>
              {t('leagues.form.endModeLegend')}
            </FieldLabel>
          ) : (
            <FieldLabel id={endModeLabelId}>{t('leagues.form.endModeLegend')}</FieldLabel>
          )}
          <SegmentedControl
            name="end_mode"
            value={values.endMode}
            disabled={periodLocked}
            aria-labelledby={endModeLabelId}
            aria-describedby={endModeDescription}
            options={(['fixed_date', 'manual'] as const).map((mode) => ({
              value: mode,
              label: t(`leagues.form.mode.${mode}`),
              disabled: periodLocked
            }))}
            onValueChange={(value) => update('endMode', value)}
          />
        </div>

        <div {...stylex.props(styles.group)}>
          <div {...stylex.props(styles.dates)}>
            <div {...stylex.props(styles.date)}>
              <DateField
                id={fieldId(base, 'startDate')}
                label={t('leagues.form.startDateLabel')}
                value={values.startDate}
                min={originalStartDate && originalStartDate < today ? undefined : today}
                locked={periodLocked || startLocked}
                required
                aria-describedby={lockReason ? lockReasonId : undefined}
                error={errorText('startDate')}
                onChange={(event) => update('startDate', event.target.value)}
              />
            </div>
            {fixed && (
              <div {...stylex.props(styles.date)}>
                <DateField
                  id={fieldId(base, 'endDate')}
                  label={t('leagues.form.endDateLabel')}
                  value={values.endDate}
                  min={values.startDate || today}
                  locked={periodLocked}
                  required
                  aria-describedby={periodLocked ? lockReasonId : undefined}
                  error={errorText('endDate')}
                  onChange={(event) => update('endDate', event.target.value)}
                />
              </div>
            )}
          </div>
          {season && <p {...stylex.props(styles.caption)}>{season}</p>}
          <output {...stylex.props(styles.visuallyHidden)}>{announcement}</output>
          {lockReason && (
            <p id={lockReasonId} {...stylex.props(styles.lockReason)}>
              {lockReason}
            </p>
          )}
        </div>

        <TextField
          id={fieldId(base, 'minimumMatches')}
          type="number"
          inputMode="numeric"
          label={t('leagues.form.minimumLabel')}
          helper={t('leagues.form.minimumHelp')}
          min={LEAGUE_MINIMUM_MATCHES_MIN}
          max={LEAGUE_MINIMUM_MATCHES_MAX}
          value={values.minimumMatches}
          required
          error={errorText('minimumMatches')}
          onChange={(event) => update('minimumMatches', event.target.value)}
        />

        {footer}
        {formError && (
          <Notice ref={formErrorRef} tone="error" role="alert" tabIndex={-1}>
            {t(`leagues.errors.${formError}`)}
          </Notice>
        )}
      </div>

      <StickyActions>
        <Button type="submit" busy={busy}>
          {busy ? submittingLabel : submitLabel}
        </Button>
        {onCancel && (
          <Button variant="ghost" size="md" disabled={busy} onClick={onCancel}>
            {t('leagues.detail.cancelEdit')}
          </Button>
        )}
      </StickyActions>
    </form>
  );
}
