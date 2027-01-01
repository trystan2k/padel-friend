/**
 * The rules of the match detail page: who is in which group, the place a newcomer would get, the
 * averages and the facts. Components only draw the result and hold the copy.
 */
import type { MatchCurrency, MatchEventDetail } from './match-contracts';
import type { ManagementParticipant } from './match-management-model';
import { fillingGroup, waitingFor } from './match-model';
import { pairBalance, type PairBalance } from './match-pairs';
import { requiresMatchReconfirmation } from './match-reconfirmation-model';
import {
  matchRegistrationGroup,
  matchRegistrationReservePosition,
  type MatchRegistrationParticipation,
  type MatchRosterEntry,
  type MyMatchRegistration
} from './match-registration-model';

export type MatchGroup = {
  number: number;
  /** In joining order. */
  players: MatchRosterEntry[];
  complete: boolean;
  placesLeft: number;
};

export type MatchRosterGroups = {
  complete: MatchGroup[];
  /** The group that can still fill; empty when the next newcomer would start it. */
  filling: MatchGroup | null;
  /** Reserve players who cannot get a group of their own under the maximum. */
  queue: MatchRosterEntry[];
  notPlaying: MatchRosterEntry[];
  /** Organizer only: they hold a place but are never drawn as playing. */
  awaiting: ManagementParticipant[];
};

/** Under four registrations nobody ever plays: there is no group to wait for. */
export function canFormGroup(maximum: number | null): boolean {
  return maximum === null || maximum >= 4;
}

/** No group can fill any more. `registration_open` is also false at the limit, so it can't tell. */
export function signUpClosed(
  event: Pick<MatchEventDetail, 'is_past' | 'registration_cutoff_at' | 'as_of'>
): boolean {
  return event.is_past || Date.parse(event.registration_cutoff_at) <= Date.parse(event.as_of);
}

/** The public roster plus the accepted players only the organizer's read has. */
function withParticipants(
  roster: MatchRosterEntry[],
  participants: ManagementParticipant[]
): MatchRosterEntry[] {
  const entries = [...roster];
  let playing = 0;
  let reserve = 0;
  for (const player of participants.toSorted((a, b) => a.accepted_order - b.accepted_order)) {
    if (requiresMatchReconfirmation(player) || player.participation === null) continue;
    const plays = player.participation === 'playing';
    if (plays) playing += 1;
    else reserve += 1;
    if (entries.some((entry) => entry.accepted_order === player.accepted_order)) continue;
    entries.push({
      accepted_order: player.accepted_order,
      display_name: player.display_name,
      display_level: player.display_level,
      is_provisional: player.is_provisional,
      participation: player.participation,
      registration_source: 'member',
      group_number: plays ? Math.ceil(playing / 4) : null,
      reserve_position: plays ? null : reserve
    });
  }
  return entries.sort((a, b) => a.accepted_order - b.accepted_order);
}

export function rosterGroups({
  roster,
  participants = [],
  accepted,
  maximum,
  closed,
  callerOrder = null
}: {
  roster: MatchRosterEntry[];
  participants?: ManagementParticipant[];
  /** `accepted_count`: it includes players who must reconfirm. */
  accepted: number;
  maximum: number | null;
  /** See `signUpClosed`. */
  closed: boolean;
  /** The caller's `accepted_order`; a waiting player keeps seeing their own group. */
  callerOrder?: number | null;
}): MatchRosterGroups {
  const entries = withParticipants(roster, participants);
  const numbered = new Map<number, MatchRosterEntry[]>();
  for (const entry of entries) {
    if (entry.participation !== 'playing' || entry.group_number === null) continue;
    numbered.set(entry.group_number, [...(numbered.get(entry.group_number) ?? []), entry]);
  }
  const complete = [...numbered]
    .sort(([a], [b]) => a - b)
    .map(([number, players]) => ({ number, players, complete: true, placesLeft: 0 }));
  const reserve = entries.filter((entry) => entry.participation === 'reserve');
  const left = entries.filter((entry) => entry.participation === 'reserve_not_playing');
  const playing = complete.length * 4;
  const open = fillingGroup({
    playing,
    reserve: reserve.length,
    accepted,
    maximum,
    registrationOpen: !closed
  });
  // Players who must reconfirm keep their places, as on the match card: nobody new can join the
  // waiting group then, though the players in it still wait for one.
  const forming =
    !closed &&
    (open !== null ||
      (waitingFor({ playing, maximum }) === 'group' &&
        reserve.some((entry) => entry.accepted_order === callerOrder)));
  return {
    complete,
    filling: forming
      ? {
          number: complete.length + 1,
          players: reserve,
          complete: false,
          placesLeft: 4 - reserve.length
        }
      : null,
    queue: closed || forming ? [] : reserve,
    notPlaying: closed
      ? [...reserve, ...left].sort((a, b) => a.accepted_order - b.accepted_order)
      : left,
    awaiting: participants.filter(requiresMatchReconfirmation)
  };
}

/** The group the player with this `accepted_order` is in. */
export function ownGroup(groups: MatchRosterGroups, callerOrder: number | null): MatchGroup | null {
  if (callerOrder === null) return null;
  const all = groups.filling ? [...groups.complete, groups.filling] : groups.complete;
  return (
    all.find((group) => group.players.some((player) => player.accepted_order === callerOrder)) ??
    null
  );
}

/** Own group, else the filling one, else Group 1. All other groups are "Also playing". */
export function heroGroup(
  groups: MatchRosterGroups,
  callerOrder: number | null
): MatchGroup | null {
  return ownGroup(groups, callerOrder) ?? groups.filling ?? groups.complete[0] ?? null;
}

export type ForecastPlace =
  | { kind: 'group'; group: number }
  | { kind: 'reserve'; position: number };

/** The place a newcomer would get now. Another player can be faster: never promise it. */
export function forecastPlace(
  event: Pick<
    MatchEventDetail,
    | 'status'
    | 'is_past'
    | 'registration_open'
    | 'accepted_count'
    | 'playing_count'
    | 'reserve_count'
    | 'maximum_registrations'
  >
): ForecastPlace | null {
  const maximum = event.maximum_registrations ?? null;
  if (
    event.status === 'cancelled' ||
    event.is_past ||
    !event.registration_open ||
    (maximum !== null && event.accepted_count >= maximum)
  )
    return null;
  // The match card's rule: players who must reconfirm keep their places, although the server,
  // which ranks only confirmed players, would seat a newcomer for the moment.
  return fillingGroup({
    playing: event.playing_count,
    reserve: event.reserve_count,
    accepted: event.accepted_count,
    maximum,
    registrationOpen: true
  }) !== null
    ? { kind: 'group', group: event.playing_count / 4 + 1 }
    : { kind: 'reserve', position: event.reserve_count + 1 };
}

const hundredths = (level: number) => Math.round(level * 100);

/** Two decimals, summed in hundredths so 3.695 rounds up. Null when a level is missing. */
export function averageLevel(levels: (number | null)[]): number | null {
  let total = 0;
  for (const level of levels) {
    if (level === null) return null;
    total += hundredths(level);
  }
  return levels.length === 0 ? null : Math.round(total / levels.length) / 100;
}

export function groupAverage(group: MatchGroup): number | null {
  return averageLevel(group.players.map((player) => player.display_level));
}

/** "Close to yours": at most this many hundredths of a level apart. */
const CLOSE_HUNDREDTHS = 25;

export type MatchInsight =
  | { kind: 'balance'; balance: PairBalance }
  | { kind: 'your_group' | 'with_you' | 'group_average'; average: number }
  | { kind: 'close_to_you'; average: number; level: number }
  /** `others`: how many more players the court needs after the caller. */
  | { kind: 'fill'; others: 0 | 1 }
  | { kind: 'queue_only'; waiting: number };

function setBalance(group: MatchGroup): PairBalance | null {
  const levels = (team: 'team_a' | 'team_b') =>
    group.players.filter((player) => player.planned_team === team).map((p) => p.display_level);
  const [a, b, ...restA] = levels('team_a');
  const [c, d, ...restB] = levels('team_b');
  if (a === undefined || b === undefined || c === undefined || d === undefined) return null;
  return restA.length + restB.length > 0 ? null : pairBalance([a, b], [c, d]);
}

/** The line under the court; the first rule that matches wins. */
export function matchInsight({
  friendly,
  callerLevel,
  own,
  hero,
  forecast,
  canAct,
  registrationOpen,
  waiting
}: {
  /** A friendly match shows no average. */
  friendly: boolean;
  callerLevel: number | null;
  own: MatchGroup | null;
  hero: MatchGroup | null;
  forecast: ForecastPlace | null;
  /** The caller has no place or request yet and can take one now. */
  canAct: boolean;
  registrationOpen: boolean;
  /** Players in the reserve queue. */
  waiting: number;
}): MatchInsight | null {
  if (own) {
    const balance = own.complete ? setBalance(own) : null;
    if (balance) return { kind: 'balance', balance };
    const average = friendly ? null : groupAverage(own);
    return average === null ? null : { kind: 'your_group', average };
  }
  if (canAct && forecast?.kind === 'group' && hero && !hero.complete) {
    const levels = hero.players.map((player) => player.display_level);
    const average = friendly || levels.length === 0 ? null : averageLevel([...levels, callerLevel]);
    if (average !== null) return { kind: 'with_you', average };
    const others = hero.placesLeft - 1;
    return others === 0 || others === 1 ? { kind: 'fill', others } : null;
  }
  if (canAct && forecast?.kind === 'reserve') return { kind: 'queue_only', waiting };
  if (friendly || !hero?.complete) return null;
  const average = groupAverage(hero);
  if (average === null) return null;
  return registrationOpen &&
    callerLevel !== null &&
    Math.abs(hundredths(callerLevel) - hundredths(average)) <= CLOSE_HUNDREDTHS
    ? { kind: 'close_to_you', average, level: callerLevel }
    : { kind: 'group_average', average };
}

export type MatchFacts = {
  /** Null shows as "Any". */
  level: { min: number; max: number } | null;
  /** Null leaves the fact out. */
  price: { minor: number; currency: MatchCurrency } | null;
  /** The closing time, or the number of players once nobody can sign up. */
  last: { kind: 'closes'; at: string } | { kind: 'players'; count: number };
};

/** Both limits or none; null is "any level". The limits are included. */
export function levelRange(
  event: Pick<MatchEventDetail, 'restriction_enabled' | 'min_level' | 'max_level'>
): { min: number; max: number } | null {
  const { min_level: min, max_level: max } = event;
  return event.restriction_enabled && min !== null && max !== null ? { min, max } : null;
}

export function matchFacts(
  event: Pick<
    MatchEventDetail,
    | 'restriction_enabled'
    | 'min_level'
    | 'max_level'
    | 'price_minor'
    | 'currency'
    | 'registration_open'
    | 'registration_cutoff_at'
    | 'playing_count'
  >
): MatchFacts {
  const { price_minor: minor, currency } = event;
  return {
    level: levelRange(event),
    price: minor !== null && currency !== null ? { minor, currency } : null,
    last: event.registration_open
      ? { kind: 'closes', at: event.registration_cutoff_at }
      : { kind: 'players', count: event.playing_count }
  };
}

/** An empty read while someone holds a place is a broken one, never a free court. */
export function rosterMissing(
  roster: MatchRosterEntry[],
  event: Pick<MatchEventDetail, 'accepted_count' | 'reconfirmation_required_count'> | null
): boolean {
  return (
    roster.length === 0 &&
    event !== null &&
    event.accepted_count > (event.reconfirmation_required_count ?? 0)
  );
}

/** The confirmed place as last seen on this visit, to tell when it moved up. */
export type PlaceSnapshot = {
  attempt: string | number;
  participation: MatchRegistrationParticipation;
  groupCount: number;
};

export type MovedUp = 'group_filled' | 'player_left';

export function placeSnapshot(
  registration: MyMatchRegistration,
  groupCount: number
): PlaceSnapshot | null {
  return registration.state === 'accepted'
    ? {
        attempt: registration.attempt_id ?? registration.accepted_order,
        participation: registration.participation,
        groupCount
      }
    : null;
}

/** Only the same attempt moves up: leaving and joining again is a new place. */
export function movedUp(
  previous: PlaceSnapshot | null,
  current: PlaceSnapshot | null
): MovedUp | null {
  if (
    previous?.participation !== 'reserve' ||
    current?.participation !== 'playing' ||
    previous.attempt !== current.attempt
  )
    return null;
  return current.groupCount > previous.groupCount ? 'group_filled' : 'player_left';
}

export type PlaceStatus =
  | { kind: 'playing'; group: number; approvedAt: string | null }
  | { kind: 'filling'; approvedAt: string | null }
  | { kind: 'reserve'; position: number; approvedAt: string | null }
  | { kind: 'moved_up'; group: number; reason: MovedUp }
  | { kind: 'not_playing' }
  | { kind: 'reconfirm'; deadline: string; attemptId: string }
  | { kind: 'reconfirm_missed' }
  | { kind: 'organizer_only' }
  | { kind: 'left' }
  | { kind: 'removed'; reason: string | null }
  | { kind: 'pending'; requestedAt: string | null }
  | { kind: 'declined' }
  | { kind: 'expired' };

/** The one status of the caller's place or request; null when they never had either. */
export function placeStatus({
  registration,
  playing,
  maximum,
  closed,
  isOrganizer,
  moved
}: {
  registration: MyMatchRegistration;
  playing: number;
  maximum: number | null;
  /** See `signUpClosed`. */
  closed: boolean;
  isOrganizer: boolean;
  /** Set once the place moved up during this visit. */
  moved: MovedUp | null;
}): PlaceStatus | null {
  switch (registration.state) {
    case 'accepted': {
      // Only an organizer decision has a time to show: never the organizer's own place.
      const approvedAt =
        registration.registration_source === 'creator' ? null : registration.approved_at;
      if (registration.participation === 'reserve_not_playing') return { kind: 'not_playing' };
      if (registration.participation === 'reserve') {
        if (waitingFor({ playing, maximum }) === 'group') return { kind: 'filling', approvedAt };
        const position = matchRegistrationReservePosition(registration.position, playing) ?? 1;
        return { kind: 'reserve', position, approvedAt };
      }
      const group = matchRegistrationGroup(registration.position) ?? 1;
      return moved
        ? { kind: 'moved_up', group, reason: moved }
        : { kind: 'playing', group, approvedAt };
    }
    case 'reconfirmation_required':
      return closed
        ? { kind: 'reconfirm_missed' }
        : {
            kind: 'reconfirm',
            deadline: registration.registration_cutoff_at,
            attemptId: registration.attempt_id
          };
    case 'reconfirmation_excluded':
      return { kind: 'reconfirm_missed' };
    case 'withdrawn':
      return isOrganizer ? { kind: 'organizer_only' } : { kind: 'left' };
    case 'removed_by_creator':
      return isOrganizer
        ? { kind: 'organizer_only' }
        : { kind: 'removed', reason: registration.removal_reason };
    case 'pending':
      return { kind: 'pending', requestedAt: registration.requested_at };
    case 'rejected':
      return { kind: 'declined' };
    case 'expired':
      return { kind: 'expired' };
    default:
      return null;
  }
}
