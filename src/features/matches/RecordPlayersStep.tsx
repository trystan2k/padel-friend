import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../../components/ui/Avatar/Avatar';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { SelectField } from '../../components/ui/SelectField/SelectField';
import { recordResultStyles as s } from './record-match-result.styles';
import type { RecordPlayer } from './use-record-result';

const sides = ['team_a', 'team_b'] as const;

/** Frame mychJ: who played with whom. */
export function RecordPlayersStep({
  people,
  players,
  order,
  onOrderChange,
  callerId,
  planned,
  editing,
  onToggleEditing,
  teamError
}: {
  people: Record<(typeof sides)[number], RecordPlayer[]>;
  /** Everybody of the group, for the selects. */
  players: RecordPlayer[];
  order: string[];
  onOrderChange: (order: string[]) => void;
  callerId: string | null;
  /** The players are ordered by the organizer's planned pairs. */
  planned: boolean;
  editing: boolean;
  onToggleEditing: () => void;
  /** A refusal that names one team, or null side for both. */
  teamError: { side: (typeof sides)[number] | null; message: string } | null;
}) {
  const { t } = useTranslation();
  const name = (player: RecordPlayer) => player.display_name ?? t('matches.results.unknownPlayer');
  return (
    <Card render={<section />} data-result-section="teams" xstyle={s.teamsCard}>
      <p {...stylex.props(s.note)}>
        {t(planned ? 'matches.results.entry.plannedPairs' : 'matches.results.suggested')}
      </p>
      {sides.map((side, sideIndex) => {
        const invalid = teamError !== null && (teamError.side ?? side) === side;
        return (
          <div key={side} {...stylex.props(s.team)}>
            <h2 {...stylex.props(s.teamLabel)}>{t(`matches.results.teams.${side}`)}</h2>
            {people[side].map((player, seat) => {
              const position = sideIndex * 2 + seat;
              const viewer = player.user_id === callerId;
              return editing ? (
                <SelectField
                  key={seat}
                  label={t('matches.results.playerSlot', {
                    team: t(`matches.results.teams.${side}`),
                    number: seat + 1
                  })}
                  value={order[position]}
                  aria-invalid={invalid || undefined}
                  aria-describedby={invalid ? `team-error-${side}` : undefined}
                  onChange={(event) => {
                    const next = [...order];
                    const other = next.indexOf(event.target.value);
                    [next[position], next[other]] = [next[other]!, next[position]!];
                    onOrderChange(next);
                  }}
                >
                  {players.map((option) => (
                    <option key={option.user_id} value={option.user_id}>
                      {name(option)}
                    </option>
                  ))}
                </SelectField>
              ) : (
                <div key={seat} {...stylex.props(s.player)}>
                  <Avatar name={player.display_name} tone={viewer ? 'self' : 'player'} />
                  <span {...stylex.props(s.playerName)}>
                    {viewer ? t('matches.results.you') : name(player)}
                  </span>
                </div>
              );
            })}
            {invalid && (
              <p id={`team-error-${side}`} role="alert" {...stylex.props(s.error)}>
                {t('matches.results.teamError', {
                  team: t(`matches.results.teams.${side}`),
                  message: teamError.message
                })}
              </p>
            )}
          </div>
        );
      })}
      <Button variant="secondary" size="md" aria-expanded={editing} onClick={onToggleEditing}>
        {t('matches.results.changeTeams')}
      </Button>
    </Card>
  );
}
