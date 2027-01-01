/** What a `MatchHero` draws for a match and its group, shared by the pages that show one. */
import type { TFunction } from 'i18next';
import type { CourtPlace } from '../../components/ui/CourtLineup/CourtLineup';
import type { IconName } from '../../components/ui/Icon/Icon';
import type { StatusBadgeTone } from '../../components/ui/StatusBadge/StatusBadge';
import { formatDisplayLevel } from '../player/rating-config';
import type { MatchEventDetail } from './match-contracts';
import { shortNames } from './match-pairs';
import type { MatchRosterEntry } from './match-registration-model';

export function competitionPill(
  t: TFunction,
  event: Pick<MatchEventDetail, 'competition_status' | 'event_type'>
): { tone: StatusBadgeTone; icon: IconName; text: string } {
  if (event.competition_status === 'ranked')
    return { tone: 'highlight', icon: 'star', text: t('matches.competition.ranked') };
  if (event.competition_status === 'unranked')
    return { tone: 'neutral', icon: 'circle-off', text: t('matches.competition.unranked') };
  return event.event_type === 'friendly'
    ? { tone: 'neutral', icon: 'smile', text: t('matches.type.friendly') }
    : { tone: 'neutral', icon: 'trophy', text: t('matches.type.competitive') };
}

/** The four places of a group's court: its players, then the claimed and the free ones. */
export function groupPlaces({
  t,
  locale,
  players,
  callerOrder,
  claim = null
}: {
  t: TFunction;
  locale: string;
  players: MatchRosterEntry[];
  callerOrder: number | null;
  /** Stands on the first free place. */
  claim?: { label: string; spokenName?: string } | null;
}): [CourtPlace, CourtPlace, CourtPlace, CourtPlace] {
  const short = shortNames(players, t('matchRegistration.roster.playerFallback'));
  const places: CourtPlace[] = players.map((player, index) => {
    const self = player.accepted_order === callerOrder;
    const level =
      player.display_level === null ? null : formatDisplayLevel(player.display_level, locale);
    return {
      label: self ? t('home.nextMatch.you') : short[index]!,
      spokenName: self ? undefined : (player.display_name ?? undefined),
      name: player.display_name,
      isSelf: self,
      ...(level !== null && {
        level: { text: level, spoken: t('home.nextMatch.spokenLevel', { level }) }
      })
    };
  });
  for (let index = places.length; index < 4; index += 1)
    places.push(
      claim && index === players.length
        ? { free: true, claim: true, ...claim }
        : { free: true, label: t('matches.detail.free') }
    );
  const [first, second, third, fourth] = places;
  return [first!, second!, third!, fourth!];
}
