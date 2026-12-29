import type { TFunction } from 'i18next';
import type { IconName } from '../../components/ui/Icon/Icon';
import type { StatusBadgeTone } from '../../components/ui/StatusBadge/StatusBadge';
import type { MatchCallerParticipation, MatchEventCard } from './match-contracts';
import { seatSummary, waitingFor, type SeatSummary } from './match-model';

/** Which list the card sits in: it decides which pills matter most. */
export type MatchCardContext = 'available' | 'my';

export type MatchPillKey =
  | 'cancelled'
  | 'closed'
  | 'reconfirm'
  | 'playing'
  | 'filling'
  | 'reserve'
  | 'notPlaying'
  | 'invited'
  | 'ranked'
  | 'organizer'
  | 'type'
  | 'approval';

export type MatchPill = { key: MatchPillKey; tone: StatusBadgeTone; icon: IconName };

const PILL_LIMIT = 3;

const PARTICIPATIONS: readonly MatchCallerParticipation[] = [
  'playing',
  'reserve',
  'reserve_not_playing',
  'reconfirmation_required'
];

/** The roster place, else the badge: an older list function sends only the badge. */
export function callerParticipation(
  event: Pick<MatchEventCard, 'caller_participation' | 'caller_badge'>
): MatchCallerParticipation | null {
  return (
    event.caller_participation ??
    PARTICIPATIONS.find((participation) => participation === event.caller_badge) ??
    null
  );
}

export function matchSeats(event: MatchEventCard): SeatSummary | null {
  return seatSummary({
    cancelled: event.status === 'cancelled',
    playing: event.playing_count,
    reserve: event.reserve_count,
    accepted: event.accepted_count,
    maximum: event.maximum_registrations ?? null,
    registrationOpen: event.registration_open,
    participation: callerParticipation(event)
  });
}

export function seatLabel(t: TFunction, { label }: SeatSummary): string {
  return 'count' in label
    ? t(label.kind === 'places_left' ? 'matches.seats.placesLeft' : 'matches.seats.moreToPlay', {
        count: label.count
      })
    : t(
        {
          playing: 'matches.seats.playing',
          full: 'matches.seats.full',
          reserve_open: 'matches.seats.reserveOpen'
        }[label.kind]
      );
}

/** What a player in reserve waits for on this match. */
export function eventWaitingFor(
  event: Pick<MatchEventCard, 'playing_count' | 'maximum_registrations'>
) {
  return waitingFor({
    playing: event.playing_count,
    maximum: event.maximum_registrations ?? null
  });
}

/** True only once the cutoff has passed: a full match also has `registration_open` false. */
function cutoffPassed(event: MatchEventCard, asOf: string): boolean {
  return !event.registration_open && Date.parse(event.registration_cutoff_at) <= Date.parse(asOf);
}

function playerPill(event: MatchEventCard): MatchPill | null {
  switch (callerParticipation(event)) {
    case 'reconfirmation_required':
      return { key: 'reconfirm', tone: 'warning', icon: 'triangle-alert' };
    case 'playing':
      return { key: 'playing', tone: 'positive', icon: 'circle-check' };
    case 'reserve':
      return {
        key: eventWaitingFor(event) === 'group' ? 'filling' : 'reserve',
        tone: 'neutral',
        icon: 'hourglass'
      };
    case 'reserve_not_playing':
      return { key: 'notPlaying', tone: 'neutral', icon: 'user-minus' };
    default: {
      const invited = event.caller_invitation
        ? event.caller_invitation.effective_status === 'pending'
        : event.caller_is_invited;
      return invited ? { key: 'invited', tone: 'highlight', icon: 'mail' } : null;
    }
  }
}

const needsApproval = (event: MatchEventCard) =>
  event.status !== 'cancelled' &&
  callerParticipation(event) === null &&
  event.caller_requires_approval;

/**
 * At most three pills. Cancelled, closed, the player's own state, Ranked, Organizer, type and
 * Approval compete in that order; on Available the type always keeps its place and is drawn before
 * Ranked (frame ENn8Q). On My matches Ranked replaces the type, as ranked is always competitive.
 */
export function matchPills(
  event: MatchEventCard,
  context: MatchCardContext,
  asOf: string
): MatchPill[] {
  const cancelled = event.status === 'cancelled';
  const state: MatchPill | null = cancelled
    ? { key: 'cancelled', tone: 'danger', icon: 'ban' }
    : cutoffPassed(event, asOf)
      ? { key: 'closed', tone: 'neutral', icon: 'lock' }
      : null;
  const ranked: MatchPill | null =
    event.competition_status === 'ranked'
      ? { key: 'ranked', tone: 'highlight', icon: 'star' }
      : null;
  const organizer: MatchPill | null =
    event.caller_badge === 'creator' || event.caller_eligibility === 'creator'
      ? { key: 'organizer', tone: 'neutral', icon: 'shield' }
      : null;
  const type: MatchPill =
    event.event_type === 'competitive'
      ? { key: 'type', tone: 'positive', icon: 'swords' }
      : { key: 'type', tone: 'neutral', icon: 'smile' };
  const approval: MatchPill | null = needsApproval(event)
    ? { key: 'approval', tone: 'neutral', icon: 'user-check' }
    : null;
  const player = cancelled ? null : playerPill(event);
  const present = (pills: (MatchPill | null)[]) => pills.filter((pill) => pill !== null);

  if (context === 'my')
    return present([state, player, ranked, organizer, ranked ? null : type, approval]).slice(
      0,
      PILL_LIMIT
    );

  const first = present([state, player, ranked]).slice(0, PILL_LIMIT - 1);
  const chosen = [...first, type, ...present([organizer, approval])].slice(0, PILL_LIMIT);
  const order: MatchPillKey[] = [type.key, 'ranked', 'organizer', 'approval'];
  return chosen.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}

export type MatchNote =
  | 'fillingNotice'
  | 'reserveNotice'
  | 'rankedMembersOnly'
  | 'guestApprovalRequired'
  | 'outOfRangeApprovalRequired';

/** The sentence under the pills. An approval pill that did not fit leaves its sentence here. */
export function matchNote(event: MatchEventCard, pills: readonly MatchPill[]): MatchNote | null {
  if (event.status === 'cancelled') return null;
  const participation = callerParticipation(event);
  if (participation === 'reserve')
    return eventWaitingFor(event) === 'group' ? 'fillingNotice' : 'reserveNotice';
  if (participation !== null) return null;
  if (event.caller_eligibility === 'ranked_members_only') return 'rankedMembersOnly';
  if (!needsApproval(event) || pills.some((pill) => pill.key === 'approval')) return null;
  return event.caller_eligibility === 'out_of_range'
    ? 'outOfRangeApprovalRequired'
    : 'guestApprovalRequired';
}
