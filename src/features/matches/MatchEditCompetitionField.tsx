import * as stylex from '@stylexjs/stylex';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { controlStyles } from '../../components/ui/control.styles';
import { SegmentedControl } from '../../components/ui/SegmentedControl/SegmentedControl';
import { matchEditStyles as edit } from './match-edit.styles';
import { formatMatchLeaguePeriod, type MatchCompetitionState } from './match-league-selection';
import type { MatchEditDraft } from './match-management-edit';

/**
 * Ranked/Unranked choice plus League select of the edit dialog. The current League stays
 * selectable even when the options reader no longer lists it (e.g. closed after booking): the
 * server decides; this control never downgrades the event on its own.
 */
export function MatchEditCompetitionField({
  competition,
  change,
  error,
  disabled = false
}: {
  competition: MatchCompetitionState;
  change: <K extends 'competitionChoice' | 'leagueId'>(key: K, value: MatchEditDraft[K]) => void;
  error?: string;
  /** Mirrors the surrounding `fieldset`, which only disables native controls. */
  disabled?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const { status, candidates, resolution } = competition;
  const ranked = resolution.competition === 'ranked';
  const rankedAvailable = candidates.length > 0;
  const guidanceKey =
    status === 'loading'
      ? 'loading'
      : status === 'error'
        ? 'unavailable'
        : candidates.length === 0
          ? ranked
            ? 'rankedNoEligible'
            : 'noEligible'
          : 'members';
  return (
    <fieldset
      {...stylex.props(edit.field, edit.competitionGroup)}
      aria-describedby={`${id}-guidance${error ? ` ${id}-error` : ''}`}
    >
      <legend id={`${id}-legend`} {...stylex.props(edit.competitionLegend)}>
        {t('matchCreate.competition.legend')}
      </legend>
      <SegmentedControl<'ranked' | 'unranked'>
        aria-labelledby={`${id}-legend`}
        name={`${id}-competition`}
        disabled={disabled}
        value={ranked ? 'ranked' : 'unranked'}
        options={[
          { value: 'ranked', label: t('matches.competition.ranked'), disabled: !rankedAvailable },
          { value: 'unranked', label: t('matches.competition.unranked') }
        ]}
        onValueChange={(next) => change('competitionChoice', next)}
      />
      {ranked && rankedAvailable && (
        <label {...stylex.props(edit.field)}>
          {t('matchCreate.competition.league')}
          <select
            {...stylex.props(
              controlStyles.field,
              controlStyles.size,
              controlStyles.focusRing,
              edit.select,
              Boolean(error) && controlStyles.fieldInvalid
            )}
            value={resolution.league?.id ?? ''}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => {
              change('competitionChoice', 'ranked');
              change('leagueId', event.currentTarget.value);
            }}
          >
            {resolution.league === null && (
              <option value="">{t('matchCreate.competition.choose')}</option>
            )}
            {candidates.map((league) => (
              <option key={league.id} value={league.id}>
                {league.name} · {formatMatchLeaguePeriod(league, i18n.language)}
              </option>
            ))}
          </select>
        </label>
      )}
      <p id={`${id}-guidance`} {...stylex.props(edit.copy)}>
        {t(`matches.management.edit.competition.${guidanceKey}`)}
      </p>
      {status === 'error' && (
        <Button variant="secondary" size="sm" onClick={competition.retry}>
          {t('matches.retry')}
        </Button>
      )}
      {error && (
        <span id={`${id}-error`} role="alert">
          {t(`matchCreate.errors.${error}`)}
        </span>
      )}
    </fieldset>
  );
}
