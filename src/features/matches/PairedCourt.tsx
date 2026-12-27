import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CourtLineup, type CourtPlace } from '../../components/ui/CourtLineup/CourtLineup';
import { Icon } from '../../components/ui/Icon/Icon';
import { formatDisplayLevel } from '../player/rating-config';
import { pairBalance, shortNames } from './match-pairs';
import type { PlannedTeam } from './match-registration-model';
import { pairedCourtStyles as s } from './paired-court.styles';

export type CourtPlayer = {
  display_name: string | null;
  level: number | null;
  is_self: boolean;
  pair: PlannedTeam | null;
};

type Pairs = [[CourtPlayer, CourtPlayer], [CourtPlayer, CourtPlayer]];

/**
 * The two set pairs, left and right of the net: the caller's pair first with the caller leading,
 * else team A first. Null unless all four have one.
 */
export function courtPairs(players: CourtPlayer[]): Pairs | null {
  const ordered = [...players].sort((a, b) => Number(b.is_self) - Number(a.is_self));
  const left = ordered[0]?.is_self ? ordered[0].pair : 'team_a';
  if (!left) return null;
  const [me, partner, ...extra] = ordered.filter((player) => player.pair === left);
  const [third, fourth, ...more] = ordered.filter(
    (player) => player.pair !== null && player.pair !== left
  );
  if (!me || !partner || !third || !fourth || extra.length > 0 || more.length > 0) return null;
  return [
    [me, partner],
    [third, fourth]
  ];
}

/** The court of a paired group and its balance line, on the dark hero surface. */
export function PairedCourt({ pairs, head }: { pairs: Pairs; head?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const [left, right] = pairs;
  const players = [...left, ...right];
  const names = shortNames(players, t('home.ranking.unnamed'));
  const place = (player: CourtPlayer): CourtPlace => {
    const level = player.level === null ? null : formatDisplayLevel(player.level, locale);
    return {
      label: player.is_self ? t('home.nextMatch.you') : names[players.indexOf(player)]!,
      spokenName: player.is_self ? undefined : (player.display_name ?? undefined),
      name: player.display_name,
      isSelf: player.is_self,
      ...(level !== null && {
        level: { text: level, spoken: t('home.nextMatch.spokenLevel', { level }) }
      })
    };
  };
  const mine = left[0].is_self;
  const balance = pairBalance([left[0].level, left[1].level], [right[0].level, right[1].level]);
  const court = (
    <CourtLineup
      sides={[
        {
          label: mine ? t('home.nextMatch.yourSide') : t('matches.results.teams.team_a'),
          places: [place(left[0]), place(left[1])]
        },
        {
          label: mine ? t('home.nextMatch.otherSide') : t('matches.results.teams.team_b'),
          places: [place(right[0]), place(right[1])]
        }
      ]}
    />
  );
  const averages = balance && {
    level: formatDisplayLevel(balance.overall, locale),
    yours: formatDisplayLevel(balance.teamA, locale),
    theirs: formatDisplayLevel(balance.teamB, locale)
  };
  return (
    <>
      {head ? (
        <div {...stylex.props(s.group)}>
          {head}
          {court}
        </div>
      ) : (
        court
      )}
      {balance && averages && (
        <p {...stylex.props(s.balance)}>
          <span aria-hidden="true" {...stylex.props(s.balanceIcon)}>
            <Icon name="scale" />
          </span>
          {t(
            !balance.even
              ? 'home.nextMatch.pairAverages'
              : balance.teamA === balance.teamB
                ? 'home.nextMatch.evenMatch'
                : 'home.nextMatch.evenAverages',
            averages
          )}
        </p>
      )}
    </>
  );
}
