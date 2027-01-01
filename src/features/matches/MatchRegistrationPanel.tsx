import * as stylex from '@stylexjs/stylex';
import { Button } from '../../components/ui/Button/Button';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { waitingFor, matchEventCounts } from './match-model';
import type { MatchEventDetail } from './match-contracts';
import type { MatchRegistrationAction, MyMatchRegistration } from './match-registration-model';
import { matchRegistrationErrorKey } from './match-registration-error-copy';
import { matchRegistrationStyles as s } from './match-registration.styles';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import { useMatchRegistration } from './use-match-registration';
import { MatchManagementUnavailable } from './MatchManagementUnavailable';
import type { ManagementErrorCode } from './match-management-model';
import type { CommunityJoin } from './MatchCommunityJoin';
import { FindAnotherMatch, MatchJoinBar, type JoinPlacement } from './match-join-bar';

// PAF-5.5: the sticky bar of the match detail screen and the command behind it. The caller's place
// or request itself is drawn by `MatchPlaceStatus`.

export type MatchRegistrationEvent = Pick<
  MatchEventDetail,
  | 'event_id'
  | 'registration_cutoff_at'
  | 'starts_at'
  | 'timezone'
  | 'accepted_count'
  | 'playing_count'
  | 'reserve_count'
  | 'reserve_not_playing_count'
  | 'group_count'
  | 'more_needed'
  | 'maximum_registrations'
  | 'is_past'
  | 'caller_eligibility'
  | 'caller_requires_approval'
  | 'caller_is_invited'
  | 'restriction_enabled'
  | 'min_level'
  | 'max_level'
  | 'visibility'
> &
  // When the server last read the match, which may be after the page was opened.
  Partial<Pick<MatchEventDetail, 'as_of'>>;

export function matchRegistrationCutoffPassed(
  event: Pick<MatchRegistrationEvent, 'registration_cutoff_at'>,
  now: number
): boolean {
  const target = Date.parse(event.registration_cutoff_at);
  return Number.isFinite(target) && target <= now;
}

export function matchRegistrationIsFull(
  event: Pick<MatchRegistrationEvent, 'maximum_registrations' | 'accepted_count'>
): boolean {
  return (
    event.maximum_registrations !== null && event.accepted_count >= event.maximum_registrations
  );
}

/** The action for this caller, with the invite-only case the server would refuse. */
export function registrationChoice(
  event: MatchRegistrationEvent,
  registration: MyMatchRegistration,
  action: MatchRegistrationAction,
  /** A declined invitation no longer lets the caller into an invite-only match. */
  declined = false
): MatchRegistrationAction {
  if (
    declined &&
    event.visibility !== 'community_open' &&
    (action === 'join' || action === 'request' || action === 'ranked_members_only')
  )
    return 'invited';
  // An active member may be eligible by level but still needs an invite for an
  // invite-only event. An invited caller requiring approval cannot submit a
  // request to an invite-only event, so preserve the invitation-only state there too.
  if (
    registration.state === 'none' &&
    event.caller_is_invited &&
    event.visibility === 'invite_only' &&
    (action === 'join' || (action === 'request' && event.caller_requires_approval))
  )
    return 'invited';
  // At the limit nobody can use a membership to get in.
  if (action === 'ranked_members_only' && matchRegistrationIsFull(event)) return 'full';
  return action;
}

// Smallest defensible eligibility gate: the server stays authoritative, this
// only chooses which CTA (or explicit blocked state) to present.
export function matchRegistrationAction(
  event: MatchRegistrationEvent,
  now: number
): MatchRegistrationAction {
  const clock = event.as_of ? Math.max(now, Date.parse(event.as_of)) : now;
  if (event.is_past || matchRegistrationCutoffPassed(event, clock)) return 'closed';
  if (event.caller_eligibility === 'ranked_members_only') return 'ranked_members_only';
  if (matchRegistrationIsFull(event)) return 'full';
  // The organizer who left: the server takes them back without an invitation only while the match
  // is open to the community.
  if (event.caller_eligibility === 'creator') {
    if (event.visibility !== 'community_open') return 'none';
    return 'join';
  }
  if (event.caller_is_invited && event.visibility === 'invite_only') return 'invited';
  const eligibility = event.caller_eligibility;
  if (event.caller_requires_approval) return 'request';
  if (eligibility === 'out_of_range' || eligibility === 'nonmember') return 'request';
  if (eligibility === 'member') return 'join';
  return 'none';
}

/**
 * Whether someone who left, was removed, declined or ran out of time can take a place again. An
 * expired request only when the match is open to join outright.
 */
export function canRegisterAgain(
  registration: MyMatchRegistration,
  action: MatchRegistrationAction
): boolean {
  switch (registration.state) {
    case 'withdrawn':
    case 'removed_by_creator':
      return action === 'join' || action === 'request' || action === 'invited';
    case 'rejected':
      return action === 'join' || action === 'request';
    case 'expired':
      return action === 'join';
    default:
      return false;
  }
}

function FeedbackOutput({ message, failure }: { message: string | null; failure: boolean }) {
  return (
    <output
      role={failure ? 'alert' : 'status'}
      aria-live={failure ? 'assertive' : 'polite'}
      {...stylex.props(s.status)}
    >
      {message}
    </output>
  );
}

export function MatchRegistrationPanel({
  event,
  registration,
  unavailable = null,
  invitationPending = false,
  invitationUnread = false,
  invitationEnded,
  placement,
  community,
  onRetry,
  onShare,
  shareStatus,
  children
}: {
  event: MatchRegistrationEvent;
  registration: MyMatchRegistration;
  unavailable?: ManagementErrorCode | null;
  /** A pending invitation owns the sticky bar (Accept / Decline), so Join / request steps aside (frame Fyhbv). */
  invitationPending?: boolean;
  /** No invitation came back for this match: an invited caller has to read it again. */
  invitationUnread?: boolean;
  /** How the caller's invitation ended without a place. */
  invitationEnded?: 'declined' | 'expired';
  placement: JoinPlacement;
  community: CommunityJoin;
  onRetry: () => void | Promise<void>;
  /** Set when the bar of a player with a place shares the match, instead of the top bar. */
  onShare?: () => void;
  /** What became of that share. */
  shareStatus?: ReactNode;
  /** Lower-priority panels, rendered before the sticky action bar. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const controller = useMatchRegistration({
    eventId: event.event_id,
    initialRegistration: registration,
    cutoffAt: event.registration_cutoff_at,
    asOf: event.as_of
  });

  // The server's time of the read; the device clock only stands in for an event without one.
  const [openedAt] = useState(() => Date.now());
  const now = event.as_of ? Date.parse(event.as_of) : openedAt;

  // The status card shows a success, so it is only announced.
  const success =
    controller.feedback?.kind === 'accepted' || controller.feedback?.kind === 'pending'
      ? t(`matchRegistration.feedback.${controller.feedback.kind}`)
      : null;
  const feedbackMessage = (() => {
    const feedback = controller.feedback;
    if (!feedback || feedback.kind === 'accepted' || feedback.kind === 'pending') return null;
    if (feedback.kind === 'offline') return t('matchRegistration.feedback.offline');
    return t(matchRegistrationErrorKey(feedback.code));
  })();

  const registrationAction = controller.cutoffReached
    ? 'closed'
    : matchRegistrationAction(event, now);
  const action = registrationChoice(
    event,
    registration,
    registrationAction,
    invitationEnded === 'declined'
  );
  const matchButton = useRef<HTMLButtonElement>(null);
  const focused = useRef(false);
  // Joining the community is a step of its own: the match button that replaces it takes focus.
  useEffect(() => {
    if (focused.current || !community.joinedName) return;
    if (action !== 'join' && action !== 'request') return;
    focused.current = true;
    matchButton.current?.focus();
  }, [action, community.joinedName]);

  const lowerPanels = <Fragment key="lower-panels">{children}</Fragment>;
  const again = canRegisterAgain(registration, action);
  // Frame Fyhbv: an invited caller with no place answers in the sticky bar, so no other bar
  // competes with it.
  if (invitationPending && (registration.state === 'none' || again)) return lowerPanels;

  const rejected = controller.feedback?.kind === 'error' ? controller.feedback.code : null;
  const blocked =
    unavailable ??
    (rejected === 'cancelled' ||
    rejected === 'started' ||
    rejected === 'result_protected' ||
    rejected === 'closed' ||
    rejected === 'forbidden'
      ? rejected
      : null);
  // Closed management actions must not erase the player's authoritative place or terminal history.
  if (blocked && blocked !== 'closed')
    return (
      <>
        {unavailable !== 'cancelled' &&
          unavailable !== 'started' &&
          unavailable !== 'result_protected' && <MatchManagementUnavailable reason={blocked} />}
        {lowerPanels}
      </>
    );

  const failure = controller.feedback?.kind === 'error' || controller.feedback?.kind === 'offline';
  const offline = controller.online ? null : t('matchRegistration.feedback.offline');
  const communityMessage =
    community.feedback === 'joined'
      ? t('matches.detail.community.joined', { name: community.joinedName })
      : community.feedback === 'failed'
        ? t('matches.detail.community.failed')
        : community.feedback === 'offline'
          ? t('matchRegistration.feedback.offline')
          : null;
  const feedback = (
    <FeedbackOutput
      message={feedbackMessage ?? offline ?? communityMessage}
      failure={failure || community.feedback === 'failed' || offline !== null}
    />
  );

  // Stays mounted while the bar changes, or screen readers would miss the change.
  const announcement = (
    <output
      key="announcement"
      aria-live="polite"
      {...stylex.props(accessibilityStyles.visuallyHidden)}
    >
      {success}
    </output>
  );

  if (registration.state === 'none' || again)
    return (
      <>
        {lowerPanels}
        {announcement}
        <MatchJoinBar
          action={action}
          label={
            registration.state === 'withdrawn' || registration.state === 'removed_by_creator'
              ? t('matches.management.reenter')
              : registration.state === 'rejected' && action === 'request'
                ? t('matchRegistration.request.requestAgain')
                : undefined
          }
          placement={placement}
          community={community}
          buttonRef={matchButton}
          busy={controller.pending}
          disabled={!controller.online}
          onSubmit={controller.submit}
          onRetry={onRetry}
          feedback={feedback}
          invitationUnread={
            invitationUnread && registration.state === 'none' && action === 'invited'
          }
          invitationEnded={invitationEnded}
        />
      </>
    );

  // Frame dq6Hz: nothing to do here but wait, or take a place that is sure elsewhere.
  if (registration.state === 'pending' && action !== 'closed')
    return (
      <>
        {lowerPanels}
        {announcement}
        <StickyActions
          data-match-action-bar=""
          helper={t('matchRegistration.waiting.helper')}
          xstyle={shell.actionBar}
        >
          <FindAnotherMatch />
          {feedback}
        </StickyActions>
      </>
    );

  const helper = (() => {
    if (registration.state !== 'accepted') return undefined;
    if (registration.participation === 'playing') return t('matchRegistration.place.barComplete');
    const counts = matchEventCounts(event);
    return waitingFor({ playing: counts.playing, maximum: event.maximum_registrations }) === 'group'
      ? t('matchRegistration.place.barFilling', { count: Math.max(1, 4 - counts.reserve) })
      : // The reserve card says what has to happen.
        undefined;
  })();

  return (
    <>
      {lowerPanels}
      {announcement}
      {onShare ? (
        <StickyActions data-match-action-bar="" helper={helper} xstyle={shell.actionBar}>
          <Button onClick={onShare}>{t('matches.detail.share')}</Button>
          {shareStatus}
          {feedback}
        </StickyActions>
      ) : (
        feedback
      )}
    </>
  );
}
