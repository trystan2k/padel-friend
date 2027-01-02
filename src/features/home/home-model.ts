import type { MatchEventRpcListRow } from '../matches/match-contracts';
import { isResultReviewCandidate, seatSummary, waitingFor } from '../matches/match-model';
import type { MatchRosterEntry, MyMatchRegistration } from '../matches/match-registration-model';
import type { ResultProposal } from '../matches/match-result-model';
import type { RatingHistoryItem } from '../player/rating-contracts';
import type { RatingLoad } from '../player/rating-view';
import type { PlayerRankTransition } from '../statistics/statistics-player-contracts';
import type {
  HomeAction,
  HomeActivity,
  HomeCommunity,
  HomeLevelTrend,
  HomeLineUp,
  HomeMatchCard,
  HomeNextMatch,
  HomePlace,
  HomeRankMovement,
  HomeSelection,
  HomeSkillRank
} from './home-contracts';

export const HOME_ACTIVITY_LIMIT = 5;
export const HOME_AVAILABLE_LIMIT = 3;
export const HOME_LEAGUE_TOP = 3;
export const HOME_PLACES_LIMIT = 2;
const HOME_TREND_POINTS = 10;

type CardSource = Pick<
  MatchEventRpcListRow,
  | 'event_id'
  | 'venue_name'
  | 'starts_at'
  | 'timezone'
  | 'community_name'
  | 'caller_badge'
  | 'playing_count'
  | 'more_needed'
  | 'competition_status'
>;

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Stable membership order: name, then id. The first entry is the deterministic default. */
export function sortCommunities(communities: HomeCommunity[]): HomeCommunity[] {
  return [...communities].sort(
    (a, b) => compareText(a.name.toLowerCase(), b.name.toLowerCase()) || compareText(a.id, b.id)
  );
}

/** Selection is navigation context only: an unknown id falls back without echoing anything. */
export function resolveSelection(
  communities: HomeCommunity[],
  requested: string | null
): HomeSelection {
  const sorted = sortCommunities(communities);
  const match = requested === null ? undefined : sorted.find(({ id }) => id === requested);
  return {
    selectedId: match?.id ?? sorted[0]?.id ?? null,
    requestedUnavailable: requested !== null && match === undefined
  };
}

export function toMatchCard(row: CardSource): HomeMatchCard {
  return {
    event_id: row.event_id,
    venue_name: row.venue_name,
    starts_at: row.starts_at,
    timezone: row.timezone,
    community_name: row.community_name,
    caller_badge: row.caller_badge,
    playing_count: row.playing_count,
    more_needed: row.more_needed,
    competition_status: row.competition_status
  };
}

export function toNextMatch(row: MatchEventRpcListRow, lineUp: HomeLineUp): HomeNextMatch {
  return {
    ...toMatchCard(row),
    duration_minutes: row.duration_minutes,
    court_notes: row.court_notes,
    maps_url: row.maps_url,
    group_count: row.group_count,
    maximum_registrations: row.maximum_registrations,
    accepted_count: row.accepted_count,
    reserve_count: row.reserve_count,
    event_type: row.event_type,
    line_up: lineUp
  };
}

/**
 * The caller's place, from the two reads of the next match. The roster has no user ids, so the
 * caller's row is found by accepted order. A failed or inconsistent read is `unavailable`, so a
 * partial group is never presented as theirs. A caller who must reconfirm holds no place yet.
 */
export function lineUpOf(
  roster: MatchRosterEntry[] | null,
  registration: MyMatchRegistration | null
): HomeLineUp {
  const unavailable = { status: 'unavailable' } as const;
  if (!roster || !registration) return unavailable;
  if (registration.state !== 'accepted') return { status: 'not_registered' };
  const own = roster.find((entry) => entry.accepted_order === registration.accepted_order);
  if (!own) return unavailable;
  if (own.participation === 'reserve_not_playing') return { status: 'not_playing' };
  if (own.participation !== 'playing')
    return own.reserve_position === null
      ? unavailable
      : { status: 'reserve', position: own.reserve_position };
  const group = roster.filter(
    (entry) => entry.participation === 'playing' && entry.group_number === own.group_number
  );
  if (own.group_number === null || group.length !== 4) return unavailable;
  return {
    status: 'playing',
    group: own.group_number,
    players: group.map((entry) => ({
      display_name: entry.display_name,
      level: entry.display_level,
      is_provisional: entry.is_provisional,
      is_self: entry.accepted_order === own.accepted_order,
      pair: entry.planned_team ?? null
    }))
  };
}

type PlaceSource = Pick<
  MatchEventRpcListRow,
  | 'event_id'
  | 'venue_name'
  | 'starts_at'
  | 'timezone'
  | 'status'
  | 'registration_open'
  | 'caller_eligibility'
  | 'caller_requires_approval'
  | 'caller_badge'
  | 'playing_count'
  | 'reserve_count'
  | 'accepted_count'
  | 'maximum_registrations'
>;

/** Open matches the caller can join straight away and has no part in yet. */
export function openPlacesOf(rows: PlaceSource[]): HomePlace[] {
  return rows
    .filter(
      (row) =>
        row.status === 'open' &&
        row.registration_open &&
        row.caller_eligibility === 'member' &&
        !row.caller_requires_approval &&
        !row.caller_badge
    )
    .map((row) => {
      const label = seatSummary({
        cancelled: false,
        playing: row.playing_count,
        reserve: row.reserve_count,
        accepted: row.accepted_count,
        maximum: row.maximum_registrations,
        registrationOpen: row.registration_open,
        participation: null
      })?.label;
      return {
        event_id: row.event_id,
        venue_name: row.venue_name,
        starts_at: row.starts_at,
        timezone: row.timezone,
        seats: label && 'count' in label ? { count: label.count } : null
      };
    });
}

/** Null when the rating read failed, so no trend is ever invented. */
export function levelTrendOf(rating: RatingLoad): HomeLevelTrend | null {
  if (rating.status !== 'ok') return null;
  // History arrives newest first; level review adjustments are not a "last match".
  const match = rating.history.items.find((item) => item.kind === 'match');
  return {
    points: rating.progress.points.slice(-HOME_TREND_POINTS),
    sampled: rating.progress.resolution === 'sampled',
    last_delta: match?.applied_delta ?? null
  };
}

/** Authoritative instant (not localized text) then event id; past and cancelled never qualify. */
export function pickNearestUpcoming<
  T extends Pick<MatchEventRpcListRow, 'event_id' | 'starts_at' | 'status' | 'is_past'>
>(rows: T[], asOf: string): T | null {
  const now = Date.parse(asOf);
  const eligible = rows
    .map((row) => ({ row, instant: Date.parse(row.starts_at) }))
    .filter(
      ({ row, instant }) =>
        Number.isFinite(instant) && row.status === 'open' && !row.is_past && instant > now
    )
    .sort((a, b) => a.instant - b.instant || compareText(a.row.event_id, b.row.event_id));
  return eligible[0]?.row ?? null;
}

/** Position 1 is best: a lower position than before is a move up. No prior point is "new". */
export function rankMovement(
  current: number | null,
  previous: number | null | undefined
): HomeRankMovement | null {
  if (current === null) return null;
  if (previous === null || previous === undefined) return { state: 'new' };
  if (previous === current) return { state: 'same' };
  return current < previous
    ? { state: 'up', places: previous - current }
    : { state: 'down', places: current - previous };
}

/**
 * Transitions arrive newest first for one community. Only members with a level are ranked, so the
 * database writes every ranking as complete; an incomplete point is history that was not rebuilt
 * with that rule, and shows no position.
 */
export function skillRankOf(transitions: PlayerRankTransition[]): HomeSkillRank | null {
  const [latest, ...older] = transitions;
  if (!latest) return null;
  if (latest.status !== 'ranked' || latest.position === null || !latest.complete)
    return {
      status: latest.status,
      position: null,
      rankedMembers: null,
      movement: null
    };
  const previous = older.find((item) => item.status === 'ranked' && item.complete);
  return {
    status: 'ranked',
    position: latest.position,
    rankedMembers: latest.rankedMembers,
    movement: rankMovement(latest.position, previous?.position)
  };
}

type ActionRow = Pick<
  MatchEventRpcListRow,
  | 'event_id'
  | 'venue_name'
  | 'starts_at'
  | 'timezone'
  | 'caller_badge'
  | 'result_summary'
  | 'status'
  | 'playing_count'
  | 'maximum_registrations'
>;

type ReviewableProposal = Pick<ResultProposal, 'sets' | 'submitted_by_name' | 'review_deadline_at'>;

function reviewAction(row: ActionRow, proposals: ReviewableProposal[]): HomeAction {
  const [first, ...rest] = [...proposals].sort(
    (a, b) => Date.parse(a.review_deadline_at) - Date.parse(b.review_deadline_at)
  );
  return {
    ...action(row, 'result_review', proposals.length),
    review:
      first && rest.length === 0
        ? { sets: first.sets, submitter_name: first.submitted_by_name }
        : null,
    deadline_at: first?.review_deadline_at ?? null
  };
}

function action(row: ActionRow, kind: HomeAction['kind'], count: number | null): HomeAction {
  return {
    kind,
    event_id: row.event_id,
    venue_name: row.venue_name,
    starts_at: row.starts_at,
    timezone: row.timezone,
    count,
    review: null,
    deadline_at: null
  };
}

/** A waiting player ranks the same, whatever they wait for. */
const URGENCY: Record<HomeAction['kind'], number> = {
  result_review: 0,
  reconfirmation: 1,
  organizer_requests: 2,
  group_filling: 3,
  reserve_standby: 3
};

/**
 * Actionable items from authoritative statuses only. Upcoming rows yield reconfirmation, Reserve
 * standby and organizer requests; past rows yield result review only for groups the caller may
 * approve or reject (`reviewable`). Ordered by urgency kind, then
 * instant and id so the list is stable.
 */
export function deriveActions(
  upcoming: ActionRow[],
  past: ActionRow[],
  requestCounts: ReadonlyMap<string, number>,
  reviewable: ReadonlyMap<string, ReviewableProposal[]>
): HomeAction[] {
  const items: HomeAction[] = [];
  for (const row of past) {
    const proposals = reviewable.get(row.event_id) ?? [];
    if (isResultReviewCandidate(row) && proposals.length > 0)
      items.push(reviewAction(row, proposals));
  }
  for (const row of upcoming) {
    if (row.status !== 'open') continue;
    if (row.caller_badge === 'reconfirmation_required')
      items.push(action(row, 'reconfirmation', null));
    // `reserve_not_playing` is after the cutoff: nothing is queued any more.
    else if (row.caller_badge === 'reserve') {
      const waiting = waitingFor({
        playing: row.playing_count,
        maximum: row.maximum_registrations
      });
      items.push(action(row, waiting === 'group' ? 'group_filling' : 'reserve_standby', null));
    }
    const requests = requestCounts.get(row.event_id) ?? 0;
    if (requests > 0) items.push(action(row, 'organizer_requests', requests));
  }
  return items.sort(
    (a, b) =>
      URGENCY[a.kind] - URGENCY[b.kind] ||
      Date.parse(a.starts_at) - Date.parse(b.starts_at) ||
      compareText(a.event_id, b.event_id)
  );
}

/** Committed ledger changes and committed rank transitions only, newest first and bounded. */
export function mergeActivity(
  ratingItems: RatingHistoryItem[],
  transitions: PlayerRankTransition[],
  truncated = false
): HomeActivity[] {
  const rating: HomeActivity[] = ratingItems.map((item) =>
    item.kind === 'match'
      ? {
          kind: 'rating',
          at: item.played_at,
          scope: 'global',
          event_id: item.match_event_id,
          delta: item.applied_delta,
          level: item.after_display_level,
          reliability: item.after_reliability_percent
        }
      : {
          kind: 'adjustment',
          at: item.effective_at,
          scope: 'global',
          level: item.after_display_level,
          reliability: item.after_reliability_percent
        }
  );
  const ranked = transitions.filter(
    (item) => item.status === 'ranked' && item.position !== null && item.complete
  );
  const rank: HomeActivity[] = ranked.flatMap((item, index) => {
    const before = ranked[index + 1]?.position ?? null;
    // Only an actual change is activity. The oldest point of a truncated page has an unknown
    // prior, so it is dropped rather than shown as a new entry.
    if (truncated && index === ranked.length - 1) return [];
    return item.position === before || item.position === null
      ? []
      : [
          {
            kind: 'rank' as const,
            at: item.effectiveFrom,
            scope: 'community' as const,
            position: item.position,
            previous: before
          }
        ];
  });
  return [...rating, ...rank]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || compareText(a.kind, b.kind))
    .slice(0, HOME_ACTIVITY_LIMIT);
}
