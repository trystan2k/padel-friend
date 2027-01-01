/**
 * What an invitation still tells on Match detail (PAF-317). It tells about a yes only for the
 * registration that yes created; anything newer shows the page as for any other player.
 */
import type { MatchEventDetail } from './match-contracts';
import { signUpClosed } from './match-detail-model';
import type { MatchInvitation, MatchInvitationStatus } from './match-invitation-model';
import { matchEventCounts, waitingFor } from './match-model';
import type { MyMatchRegistration } from './match-registration-model';

export type InvitationStage =
  | { kind: 'invited' }
  /** Accepted, in a complete group. */
  | { kind: 'in' }
  /** Accepted, in a group that still waits for players. */
  | { kind: 'filling'; missing: number }
  /** Accepted, and the organizer decides. */
  | { kind: 'waiting' }
  | { kind: 'declined' }
  | { kind: 'expired' }
  | { kind: 'cancelled' };

/** The server writes one timestamp to the invitation and to the registration its answer made. */
function madeByAnswer(registration: MyMatchRegistration, respondedAt: string | null): boolean {
  return (
    respondedAt !== null &&
    'requested_at' in registration &&
    registration.requested_at !== null &&
    Date.parse(registration.requested_at ?? '') === Date.parse(respondedAt)
  );
}

export function invitationStage({
  invitation,
  status,
  registration,
  event
}: {
  invitation: MatchInvitation;
  /** `effective_status`, or what the server answered since the last read. */
  status: MatchInvitationStatus;
  registration: MyMatchRegistration | null;
  event: MatchEventDetail;
}): InvitationStage | null {
  if (event.status === 'cancelled') return null;
  if (status === 'cancelled') return event.is_past ? null : { kind: 'cancelled' };
  const holds =
    registration?.state === 'accepted' ||
    registration?.state === 'pending' ||
    registration?.state === 'reconfirmation_required';
  if (status === 'accepted') {
    if (event.is_past || !registration || !madeByAnswer(registration, invitation.responded_at))
      return null;
    if (registration.state === 'pending') return signUpClosed(event) ? null : { kind: 'waiting' };
    // An approval and a reserve place have their own cards.
    if (registration.state !== 'accepted' || registration.approved_at !== null) return null;
    if (registration.participation === 'playing') return { kind: 'in' };
    const counts = matchEventCounts(event);
    return registration.participation === 'reserve' &&
      waitingFor({ playing: counts.playing, maximum: event.maximum_registrations ?? null }) ===
        'group'
      ? { kind: 'filling', missing: Math.max(1, 4 - counts.reserve) }
      : null;
  }
  // A place or a request says more than an unanswered or a refused invitation.
  if (holds) return null;
  if (status === 'pending') {
    if (event.is_past) return null;
    return signUpClosed(event) ? { kind: 'expired' } : { kind: 'invited' };
  }
  // Someone who joined after all, then left or was removed, has a newer story.
  return registration && registration.state !== 'none' ? null : { kind: status };
}
