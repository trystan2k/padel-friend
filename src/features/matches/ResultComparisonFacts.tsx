import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { FactList, type Fact } from '../../components/ui/FactList/FactList';
import type { MatchEventDetail } from './match-contracts';
import type {
  ComparedGames,
  OutcomeChange,
  PlayerChange,
  ResultComparison
} from './result-comparison';
import { formatResultMoment, pendingStakes, shortName } from './result-rules';
import type { ResultSetRow } from './match-result-model';

type Names = (id: string) => string | null;

function scoreOf(t: TFunction, games: ComparedGames) {
  const score = `${games.first}–${games.second}`;
  return games.completed ? score : t('matches.corrections.page.notFinished', { score });
}

function outcomeTitle(t: TFunction, outcome: OutcomeChange, name: (id: string) => string): string {
  if (outcome.code === 'pairs') {
    if (outcome.to === 'win')
      return t(`matches.corrections.page.outcome.${outcome.same ? 'pairStillWins' : 'pairWins'}`, {
        first: name(outcome.winners[0]!),
        second: name(outcome.winners[1]!)
      });
    const draw = outcome.to === 'draw';
    return outcome.same
      ? t(`matches.corrections.page.outcome.${draw ? 'stillDraw' : 'stillIncomplete'}`)
      : t(`matches.results.meaning.${outcome.to}`);
  }
  const { from, to } = outcome;
  const capital = (value: string) => value[0]!.toUpperCase() + value.slice(1);
  return t(
    `matches.corrections.page.outcome.${from === to ? `still${capital(to)}` : `${from}To${capital(to)}`}`
  );
}

function playerTitle(
  t: TFunction,
  change: PlayerChange,
  viewerId: string | null,
  name: (id: string) => string
): Pick<Fact, 'title' | 'meta'> {
  if (change.code === 'replaced') {
    const key =
      change.player === viewerId
        ? 'youInstead'
        : change.instead === viewerId
          ? 'insteadOfYou'
          : 'instead';
    return {
      title: t(`matches.corrections.page.${key}`, {
        name: name(change.player),
        before: name(change.instead)
      })
    };
  }
  const own = change.player === viewerId;
  return {
    title: t(`matches.corrections.page.${own ? 'youPlayWith' : 'playsWith'}`, {
      name: name(change.player),
      partner: name(change.partner)
    }),
    meta: t('matches.corrections.page.beforeWith', { partner: name(change.before) })
  };
}

/** The rows of "What changes" (frame s5TRC), then any rows the screen adds. */
export function ResultComparisonFacts({
  comparison,
  match,
  sets,
  names,
  viewerId,
  extra = [],
  ...props
}: {
  comparison: ResultComparison;
  match: Pick<MatchEventDetail, 'event_type' | 'competition_status' | 'timezone'>;
  /** The corrected sets: they decide whether a level can change at all. */
  sets: ResultSetRow[];
  names: Names;
  viewerId: string | null;
  extra?: readonly Fact[];
  'aria-label'?: string;
  'aria-labelledby'?: string;
}) {
  const { t, i18n } = useTranslation();
  const { before, outcome, time, court } = comparison;
  const name = (id: string) => shortName(names(id)) ?? t('matches.results.unknownPlayer');
  const facts: Fact[] = comparison.sets.map((change, index) => ({
    key: `set-${change.position}`,
    icon: change.kind === 'added' ? 'plus' : change.kind === 'removed' ? 'minus' : 'pencil',
    tone: change.kind === 'added' ? 'green' : undefined,
    title:
      change.kind === 'removed'
        ? t('matches.corrections.page.setRemoved', { number: change.position })
        : t(`matches.corrections.page.${change.kind === 'added' ? 'setAdded' : 'setChanged'}`, {
            number: change.position,
            score: scoreOf(t, change.games)
          }),
    // The whole official score once, under the first changed set.
    meta:
      index === 0
        ? t(
            `matches.corrections.page.before${
              before.result
                ? { win: 'Win', loss: 'Loss', draw: 'Draw', incomplete: 'Incomplete' }[
                    before.result
                  ]
                : 'Other'
            }`,
            { score: before.games.map((games) => `${games.first}–${games.second}`).join(', ') }
          )
        : undefined
  }));
  for (const change of comparison.players)
    facts.push({
      key: `${change.code}-${change.player}`,
      icon: 'users',
      ...playerTitle(t, change, viewerId, name)
    });

  const rated =
    comparison.ratingAffected && match.event_type === 'competitive'
      ? // A result that stops counting changes the levels as much as one that starts to.
        (pendingStakes(match, sets) ??
        (match.competition_status === 'ranked' ? 'level_league' : 'level'))
      : null;
  const own = outcome.code === 'viewer';
  facts.push({
    key: 'outcome',
    icon: 'trophy',
    title: outcomeTitle(t, outcome, name),
    meta:
      rated &&
      t(
        `matches.corrections.page.${
          rated === 'level_league'
            ? own
              ? 'levelAndLeague'
              : 'levelsAndLeague'
            : own
              ? 'levelOnly'
              : 'levelsOnly'
        }`
      )
  });

  const moment = (instant: string, dateOnly = false) =>
    formatResultMoment(instant, i18n.language, match.timezone, { dateOnly });
  if (time) {
    const sameDay = moment(time.from, true) === moment(time.to, true);
    const clock = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: match.timezone
    });
    const at = (instant: string) => (sameDay ? clock.format(new Date(instant)) : moment(instant));
    facts.push({
      key: 'time',
      icon: 'calendar-clock',
      title: t(`matches.corrections.page.${sameDay ? 'playedAt' : 'playedOn'}`, {
        time: at(time.to)
      }),
      meta: t('matches.corrections.page.timeBefore', { time: at(time.from) })
    });
  }
  if (court)
    facts.push({
      key: 'court',
      icon: 'map-pin',
      title: court.to
        ? t('matches.corrections.page.court', { court: court.to })
        : t('matches.corrections.page.courtRemoved'),
      meta: court.from
        ? t('matches.corrections.page.courtBefore', { court: court.from })
        : t('matches.corrections.page.courtBeforeNone')
    });
  return <FactList {...props} facts={[...facts, ...extra]} />;
}
