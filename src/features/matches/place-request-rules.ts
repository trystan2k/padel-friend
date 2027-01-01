/**
 * What an answer to a place request does (PAF-312). Numbers and codes in, a code with values out;
 * `place-request-copy.ts` turns the codes into text.
 */
import { averageLevel, canFormGroup, levelRange } from './match-detail-model';
import type { MatchEventDetail } from './match-contracts';
import { fillingGroup, waitingFor } from './match-model';
import type {
  AnsweredMatchRegistrationRequest,
  MatchRegistrationParticipation,
  MatchRegistrationRequest
} from './match-registration-model';

/** The counts of the latest server read: the request queue and the match both have them. */
export type PlaceCounts = {
  playing_count: number;
  reserve_count: number;
  accepted_count: number;
  maximum_registrations?: number | null | undefined;
};

export type AnswerEffect =
  /** The registration limit is reached: nobody can be added. */
  | { kind: 'full'; limit: number }
  /** The fourth player of a group. */
  | { kind: 'completes'; group: number; places: 1 }
  /** A place in a group that still waits for others; `places` are free before this yes. */
  | { kind: 'takes'; group: number; places: number }
  | { kind: 'starts_next'; group: number; places: number }
  /** `canFormGroup` is false under a maximum of 4: then nobody ever plays. */
  | { kind: 'reserve'; position: number; canFormGroup: boolean };

/**
 * What approving (or accepting) one more player does now. It ignores the closing time, and is
 * stricter than the server while a player must reconfirm: it never promises a place too many.
 */
export function answerEffect(counts: PlaceCounts): AnswerEffect {
  const maximum = counts.maximum_registrations ?? null;
  const { playing_count: playing, reserve_count: reserve, accepted_count: accepted } = counts;
  if (maximum !== null && accepted >= maximum) return { kind: 'full', limit: maximum };
  const filling = fillingGroup({ playing, reserve, accepted, maximum, registrationOpen: true });
  if (filling === null)
    return { kind: 'reserve', position: reserve + 1, canFormGroup: canFormGroup(maximum) };
  const { group } = filling;
  const places = Math.min(filling.placesLeft, maximum === null ? 4 : maximum - accepted);
  if (filling.taken === 3) return { kind: 'completes', group, places: 1 };
  return filling.taken === 0 && playing > 0
    ? { kind: 'starts_next', group, places }
    : { kind: 'takes', group, places };
}

/** The label of the approving button; null leaves the button out. */
export function approveAction(effect: AnswerEffect): 'approve' | 'reserve' | null {
  if (effect.kind === 'full') return null;
  return effect.kind === 'reserve' ? 'reserve' : 'approve';
}

/** The average of the group with one more player. Null without a group or with a missing level. */
export function averageWith(group: (number | null)[], newcomer: number | null): number | null {
  return group.length === 0 ? null : averageLevel([...group, newcomer]);
}

export type FitLine =
  | { code: 'average'; average: number }
  | { code: 'completes' }
  | { code: 'takes'; places: number }
  | { code: 'starts_next'; group: number }
  | { code: 'reserve'; position: number }
  | { code: 'no_group' }
  | { code: 'full' };

/** The line on an open card: the group average when there is one, otherwise the effect. */
export function fitLine(effect: AnswerEffect, average: number | null): FitLine {
  switch (effect.kind) {
    case 'full':
      return { code: 'full' };
    case 'reserve':
      return effect.canFormGroup
        ? { code: 'reserve', position: effect.position }
        : { code: 'no_group' };
    case 'starts_next':
      return { code: 'starts_next', group: effect.group };
    default:
      if (average !== null) return { code: 'average', average };
      return effect.kind === 'completes'
        ? { code: 'completes' }
        : { code: 'takes', places: effect.places };
  }
}

/** The request that stands on the court's claim place: the oldest that can get a place. */
export function claimRequest<
  T extends Pick<MatchRegistrationRequest, 'attempt_id' | 'eligible' | 'requested_at'>
>(requests: T[], effect: AnswerEffect): T | null {
  if (effect.kind === 'full' || effect.kind === 'reserve') return null;
  return (
    requests
      .filter((request) => request.eligible)
      .sort(
        (a, b) =>
          Date.parse(a.requested_at) - Date.parse(b.requested_at) ||
          a.attempt_id.localeCompare(b.attempt_id)
      )[0] ?? null
  );
}

/** What the organizer did or saw last on this visit; it replaces the text under the title. */
export type LastAnswer =
  | { kind: 'approved'; name: string }
  | { kind: 'approved_reserve'; name: string; position: number }
  | { kind: 'changed'; name: string };

export type SummaryTitle =
  | { code: 'requests_for_places'; requests: number; places: number }
  /** Under a maximum of 4 no group forms, so none is full. */
  | { code: 'requests'; requests: number }
  | { code: 'group_full' }
  | { code: 'match_full' }
  | { code: 'all_answered' }
  | { code: 'closed' };

export type SummaryText =
  | { code: 'first_in' }
  | { code: 'room_for_all' }
  | { code: 'approved'; name: string }
  | { code: 'approved_reserve'; name: string; position: number }
  | { code: 'changed'; name: string }
  | { code: 'reserve_left'; requests: number }
  | { code: 'full_left'; requests: number }
  | { code: 'no_group' }
  | { code: 'new_here' }
  | { code: 'ended'; requests: number }
  | { code: 'closed_answered' };

/** The title and text of the page; null when the match never had a request (use the empty state). */
export function requestsSummary({
  counts,
  open,
  answered,
  closed,
  last
}: {
  counts: PlaceCounts;
  /** Requests still pending. */
  open: Pick<MatchRegistrationRequest, 'eligible'>[];
  answered: Pick<AnsweredMatchRegistrationRequest, 'outcome'>[];
  /** Registration closed: a pending request counts as ended. */
  closed: boolean;
  last?: LastAnswer | null;
}): { title: SummaryTitle; text: SummaryText } | null {
  if (open.length === 0 && answered.length === 0) return null;
  if (closed) {
    const ended = open.length + answered.filter((entry) => entry.outcome === 'expired').length;
    return {
      title: { code: 'closed' },
      text: ended > 0 ? { code: 'ended', requests: ended } : { code: 'closed_answered' }
    };
  }
  if (open.length === 0) return { title: { code: 'all_answered' }, text: { code: 'new_here' } };

  // A request that can't be added any more doesn't compete, unless it is all that is left.
  const requests = open.filter((request) => request.eligible).length || open.length;
  const changed = last?.kind === 'changed' ? { code: 'changed' as const, name: last.name } : null;
  const effect = answerEffect(counts);
  if (effect.kind === 'full')
    return {
      title: { code: 'match_full' },
      text: changed ?? { code: 'full_left', requests }
    };
  if (effect.kind === 'reserve')
    return {
      title: effect.canFormGroup ? { code: 'group_full' } : { code: 'requests', requests },
      text:
        changed ?? (effect.canFormGroup ? { code: 'reserve_left', requests } : { code: 'no_group' })
    };
  const { places } = effect;
  const text: SummaryText =
    last?.kind === 'approved'
      ? { code: 'approved', name: last.name }
      : last?.kind === 'approved_reserve'
        ? { code: 'approved_reserve', name: last.name, position: last.position }
        : (changed ?? { code: requests > places ? 'first_in' : 'room_for_all' });
  return { title: { code: 'requests_for_places', requests, places }, text };
}

export type RequestFlag =
  | { code: 'guest' }
  | { code: 'above_range' | 'below_range'; min: number; max: number }
  | { code: 'no_level' }
  | { code: 'provisional' };

/** Every flag of a request, in the order they are drawn. The range includes its limits. */
export function requestFlags(
  request: Pick<
    MatchRegistrationRequest,
    'registration_source' | 'display_level' | 'is_provisional'
  >,
  event: Pick<MatchEventDetail, 'restriction_enabled' | 'min_level' | 'max_level'>
): RequestFlag[] {
  const flags: RequestFlag[] = [];
  if (request.registration_source === 'guest') flags.push({ code: 'guest' });
  const range = levelRange(event);
  const level = request.display_level;
  if (range) {
    if (level === null) flags.push({ code: 'no_level' });
    else if (level > range.max) flags.push({ code: 'above_range', ...range });
    else if (level < range.min) flags.push({ code: 'below_range', ...range });
  }
  if (request.is_provisional) flags.push({ code: 'provisional' });
  return flags;
}

export type AnswerOutcome =
  /** `filling`: the group still waits for players. */
  | { kind: 'in_group'; group: number; filling: boolean }
  | { kind: 'reserve'; position: number | null }
  /** Approved, but must reconfirm before holding a drawn place. */
  | { kind: 'approved' }
  | { kind: 'not_playing' }
  | { kind: 'declined' }
  | { kind: 'expired' };

/** What the server did with a request. `participation` `reserve` can still be a group's place. */
export function answerOutcome(
  answer: {
    outcome: 'accepted' | 'rejected' | 'expired';
    participation: MatchRegistrationParticipation | null;
    group_number?: number | null;
    reserve_position?: number | null;
  },
  counts: Pick<PlaceCounts, 'playing_count' | 'maximum_registrations'>
): AnswerOutcome {
  if (answer.outcome === 'rejected') return { kind: 'declined' };
  if (answer.outcome === 'expired') return { kind: 'expired' };
  const playing = counts.playing_count;
  switch (answer.participation) {
    case 'playing':
      return { kind: 'in_group', group: answer.group_number ?? playing / 4, filling: false };
    case 'reserve':
      return waitingFor({ playing, maximum: counts.maximum_registrations ?? null }) === 'group'
        ? { kind: 'in_group', group: playing / 4 + 1, filling: true }
        : { kind: 'reserve', position: answer.reserve_position ?? null };
    case 'reserve_not_playing':
      return { kind: 'not_playing' };
    default:
      return { kind: 'approved' };
  }
}
