import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { FactList, type Fact } from '../../components/ui/FactList/FactList';
import { formatSignedDelta } from '../player/rating-format';
import type { ResultMeaningCodes, ResultOutcome } from './result-rules';

/** Values for "{{first}} and {{second}}" or "You and {{partner}}"; a missing name falls back. */
function pairValues(t: TFunction, names: (string | null)[]) {
  const [first, second] = names.map((name) => name ?? t('matches.results.unknownPlayer'));
  return { first, second, partner: first };
}

/** The sentence under the score: "You and Ana win 2–1." */
export function resultVerdict(t: TFunction, outcome: ResultOutcome): string {
  if (outcome.code !== 'win') return t(`matches.results.verdict.${outcome.code}`);
  const { winnerSets, loserSets, winners, viewer } = outcome;
  return t(`matches.results.verdict.${viewer === 'won' ? 'winOwn' : 'win'}`, {
    ...pairValues(t, winners),
    winnerSets,
    loserSets
  });
}

function outcomeTitle(t: TFunction, outcome: ResultOutcome): string {
  if (outcome.code !== 'win') return t(`matches.results.meaning.${outcome.code}`);
  const { winnerSets, loserSets, winners, viewer } = outcome;
  return t(`matches.results.meaning.${viewer === 'won' ? 'winOwn' : 'win'}`, {
    ...pairValues(t, winners),
    winnerSets,
    loserSets
  });
}

function outcomeDetail(t: TFunction, outcome: ResultOutcome): string | null {
  if (outcome.code === 'draw')
    return t(`matches.results.meaning.${outcome.thirdSet ? 'drawThirdSet' : 'drawTwoSets'}`);
  if (outcome.code === 'incomplete')
    return t(`matches.results.meaning.${outcome.finishedSets === 0 ? 'noSet' : 'oneSet'}`);
  return null;
}

function leagueText(t: TFunction, { league, played, outcome }: ResultMeaningCodes): string | null {
  if (!league) return null;
  if (league.code === 'history')
    return t(`matches.results.meaning.${played ? 'history' : 'historyPlayers'}`);
  const values = { league: league.league };
  if (league.code === 'unchanged') return t('matches.results.meaning.leagueUnchanged', values);
  if (league.code === 'draw')
    return t(`matches.results.meaning.${played ? 'leagueDraw' : 'leagueDrawPairs'}`, values);
  if (!played && outcome.code === 'win')
    return t('matches.results.meaning.leagueWinPair', {
      ...values,
      ...pairValues(t, outcome.winners)
    });
  return t(
    `matches.results.meaning.${league.code === 'loss' ? 'leagueLoss' : 'leagueWin'}`,
    values
  );
}

/** Frame DsXAh: the league row of a confirmed result, or null when there is nothing to say. */
export function resultLeagueFact(t: TFunction, meaning: ResultMeaningCodes): Fact | null {
  const title = leagueText(t, meaning);
  if (!title) return null;
  const { code } = meaning.league!;
  return {
    key: 'league',
    icon:
      code === 'draw'
        ? 'scale'
        : code === 'history'
          ? 'calendar'
          : code === 'unchanged'
            ? 'circle-slash'
            : 'trophy',
    title,
    meta:
      code === 'draw'
        ? t('matches.results.approved.drawEach')
        : code === 'history'
          ? t('matches.results.meaning.friendlyLeague')
          : null
  };
}

function levelFact(
  t: TFunction,
  language: string,
  { level }: ResultMeaningCodes,
  leagueUnchanged: string | null
): Fact {
  const key = 'level';
  switch (level.code) {
    case 'up':
    case 'down':
    case 'same':
      return {
        key,
        icon:
          level.code === 'up' ? 'trending-up' : level.code === 'down' ? 'trending-down' : 'equal',
        title: t(
          `matches.results.meaning.${level.code === 'up' ? 'levelUp' : level.code === 'down' ? 'levelDown' : 'levelSame'}`
        ),
        meta:
          level.code === 'same'
            ? t('notifications.level.noChange')
            : t('matches.results.meaning.levelAbout', {
                delta: formatSignedDelta(level.delta, language)
              })
      };
    case 'updates':
      return { key, icon: 'trending-up', title: t('matches.results.meaning.levelUpdates') };
    case 'draw':
      return {
        key,
        icon: 'trending-up',
        title: t('matches.results.meaning.levelDraw'),
        meta: t('matches.results.meaning.levelDrawHint')
      };
    case 'players':
      return { key, icon: 'trending-up', title: t('matches.results.meaning.levelPlayers') };
    default:
      return {
        key,
        icon: 'equal',
        title: t('matches.results.meaning.levelNone'),
        meta:
          level.code === 'friendly' ? t('matches.results.meaning.friendlyLeague') : leagueUnchanged
      };
  }
}

/** Frames GPo9z and sLXK7: what the result means, then any rows the screen adds. */
export function ResultMeaning({
  meaning,
  extra = [],
  ...props
}: {
  /** From `resultMeaning`. */
  meaning: ResultMeaningCodes;
  extra?: readonly Fact[];
  'aria-label'?: string;
  'aria-labelledby'?: string;
}) {
  const { t, i18n } = useTranslation();
  const { outcome, league, level } = meaning;
  // An untouched league table is said under "No level changes", not under the outcome.
  const unchanged = league?.code === 'unchanged' ? leagueText(t, meaning) : null;
  // A friendly that stopped early still says why the league does not count it.
  const friendlyNote =
    level.code === 'unchanged' && league?.code === 'history'
      ? t('matches.results.meaning.friendlyLeague')
      : unchanged;
  const result: Fact = {
    key: 'outcome',
    icon: outcome.code === 'win' ? 'trophy' : outcome.code === 'draw' ? 'scale' : 'circle-slash',
    tone: outcome.code === 'win' ? 'green' : undefined,
    title: outcomeTitle(t, outcome),
    meta: (unchanged ? null : leagueText(t, meaning)) ?? outcomeDetail(t, outcome)
  };
  return (
    <FactList
      {...props}
      facts={[result, levelFact(t, i18n.language, meaning, friendlyNote), ...extra]}
    />
  );
}
