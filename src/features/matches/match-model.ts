import type {
  MatchCallerBadge,
  MatchCallerParticipation,
  MatchEventCard,
  MatchEventRpcListRow,
  MatchResultResolution
} from './match-contracts';
export type { MatchCallerBadge, MatchEventCard } from './match-contracts';
export type MatchEventListItem = MatchEventCard;

// The flat DTO caller_badge is an enumerated participation value, not a free
// string. Reserve Not Playing is a first-class member so a past-cutoff reader is
// never labelled ordinary Reserve, and an unknown token degrades to null
// instead of rendering a bogus `matches.badges.<garbage>` key.
const MATCH_CALLER_BADGES: readonly MatchCallerBadge[] = [
  'creator',
  'reconfirmation_required',
  'playing',
  'reserve',
  'reserve_not_playing',
  'invited'
];

export function matchCallerBadge(value: unknown): MatchCallerBadge | null {
  if (typeof value !== 'string') return null;
  return MATCH_CALLER_BADGES.find((badge) => badge === value) ?? null;
}

const MATCH_RESULT_RESOLUTIONS: readonly MatchResultResolution[] = [
  'awaiting_results',
  'partially_resolved',
  'completed'
];

export function matchResultResolution(value: unknown): MatchResultResolution | null {
  if (typeof value !== 'string') return null;
  return MATCH_RESULT_RESOLUTIONS.find((resolution) => resolution === value) ?? null;
}

function explicitCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function getMatchParticipation(accepted: number) {
  if (!Number.isSafeInteger(accepted) || accepted < 0) throw new Error('INVALID_MATCH_COUNT');
  const playing = Math.floor(accepted / 4) * 4;
  const reserve = accepted % 4;
  return { playing, reserve, groups: Math.floor(accepted / 4), moreNeeded: 4 - reserve };
}

/** Past events where the caller may have a result to review; the reader confirms eligibility. */
export function isResultReviewCandidate(
  row: Pick<MatchEventRpcListRow, 'status' | 'caller_badge' | 'result_summary'>
) {
  const participant = row.caller_badge === 'playing' || row.caller_badge === 'creator';
  return row.status === 'open' && participant && row.result_summary.pending_group_count > 0;
}

/** Places in groups that can be completed: a maximum of 7 has four. */
const playableSeats = (maximum: number | null) =>
  maximum === null ? Infinity : Math.floor(maximum / 4) * 4;

/** What a player with participation `reserve` waits for. */
export function waitingFor(input: { playing: number; maximum: number | null }): 'group' | 'queue' {
  return input.playing < playableSeats(input.maximum) ? 'group' : 'queue';
}

/** The group still filling, or null when nobody can complete another group. */
export function fillingGroup(input: {
  playing: number;
  reserve: number;
  /** Includes players who must reconfirm: they hold a place without being drawn. */
  accepted: number;
  maximum: number | null;
  registrationOpen: boolean;
}): { group: number; taken: number; placesLeft: number } | null {
  const { playing, reserve, accepted, maximum, registrationOpen } = input;
  if (!registrationOpen || accepted >= playableSeats(maximum)) return null;
  return { group: playing / 4 + 1, taken: reserve, placesLeft: 4 - reserve };
}

export type SeatSummary = {
  taken: 0 | 1 | 2 | 3 | 4;
  you: boolean;
  label:
    | { kind: 'playing' | 'full' | 'reserve_open' }
    | { kind: 'places_left' | 'more_to_play'; count: number };
};

/** A count as the seats a court drawing has. */
export function seats(value: number): SeatSummary['taken'] {
  return value >= 4 ? 4 : value === 3 ? 3 : value === 2 ? 2 : value === 1 ? 1 : 0;
}

/** Null when there is no court to draw. The first matching case wins. */
export function seatSummary({
  cancelled,
  playing,
  reserve,
  accepted,
  maximum,
  registrationOpen,
  participation
}: {
  cancelled: boolean;
  playing: number;
  reserve: number;
  accepted: number;
  maximum: number | null;
  registrationOpen: boolean;
  participation: MatchCallerParticipation | null;
}): SeatSummary | null {
  // A cancelled match has zero counts in the database, which would draw a free court.
  if (cancelled) return null;
  if (participation === 'playing') return { taken: 4, you: true, label: { kind: 'playing' } };
  if (participation === 'reserve' && waitingFor({ playing, maximum }) === 'group')
    return {
      taken: seats(reserve),
      you: true,
      label: { kind: 'more_to_play', count: 4 - seats(reserve) }
    };
  if (maximum !== null && accepted >= maximum)
    return { taken: 4, you: false, label: { kind: 'full' } };
  const filling = fillingGroup({ playing, reserve, accepted, maximum, registrationOpen });
  // Includes a last group that can never reach four under the maximum: that is a reserve queue.
  if (registrationOpen && filling === null && playableSeats(maximum) > 0)
    return { taken: 4, you: false, label: { kind: 'reserve_open' } };
  if (filling !== null) {
    const taken = seats(filling.taken);
    const free = 4 - taken;
    // Equality, not "at most": players who must reconfirm are accepted but hold no seat.
    const last = playableSeats(maximum) - accepted === free;
    return {
      taken,
      you: false,
      label: { kind: last ? 'places_left' : 'more_to_play', count: free }
    };
  }
  // Registration is closed, or the maximum is under four.
  return !registrationOpen && playing >= 4
    ? { taken: 4, you: false, label: { kind: 'playing' } }
    : null;
}

export type MatchEventCounts = {
  accepted: number;
  playing: number;
  reserve: number;
  reserveNotPlaying: number;
  groups: number;
  moreNeeded: number;
};

/** Narrow pre-contract compatibility input for legacy count fallback parsing. */
export type MatchEventCountInput = {
  accepted_count?: unknown;
  reconfirmation_required_count?: unknown;
  playing_count?: unknown;
  reserve_count?: unknown;
  reserve_not_playing_count?: unknown;
  group_count?: unknown;
  more_needed?: unknown;
};

// Explicit flat counts are authoritative: reserve_count already excludes Reserve
// Not Playing, so a past-cutoff event is never displayed as if its not-playing
// players were ordinary Reserve. A payload without the explicit keys falls back
// to the pre-cutoff quartet derivation.
export function matchEventCounts(event: MatchEventCountInput): MatchEventCounts {
  const accepted = explicitCount(event.accepted_count);
  const playing = explicitCount(event.playing_count);
  const reserve = explicitCount(event.reserve_count);
  const groups = explicitCount(event.group_count);
  const moreNeeded = explicitCount(event.more_needed);
  const reserveNotPlaying = explicitCount(event.reserve_not_playing_count) ?? 0;
  if (
    accepted !== null &&
    playing !== null &&
    reserve !== null &&
    groups !== null &&
    moreNeeded !== null
  )
    return { accepted, playing, reserve, reserveNotPlaying, groups, moreNeeded };
  const derived = getMatchParticipation(
    Math.max(0, (accepted ?? 0) - (explicitCount(event.reconfirmation_required_count) ?? 0))
  );
  return {
    accepted: accepted ?? 0,
    playing: derived.playing,
    reserve: derived.reserve,
    reserveNotPlaying,
    groups: derived.groups,
    moreNeeded: derived.moreNeeded
  };
}

export function getMatchBadge(input: { creator: boolean; accepted: boolean; invited: boolean }) {
  if (input.accepted) return 'accepted' as const;
  if (input.invited) return 'invited' as const;
  if (input.creator) return 'accepted' as const;
  return null;
}
