import * as stylex from '@stylexjs/stylex';
import { Button } from '../../components/ui/Button/Button';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { matchEventCounts, waitingFor } from './match-model';
import type { MatchEventDetail } from './match-contracts';
import {
  matchRegistrationGroup,
  matchRegistrationReservePosition,
  type MatchRegistrationAction,
  type MyMatchRegistration
} from './match-registration-model';
import { matchRegistrationErrorKey } from './match-registration-error-copy';
import { matchRegistrationStyles as s } from './match-registration.styles';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import { registrationActionTone, registrationStateTone } from './match-status-tone';
import { useMatchRegistration } from './use-match-registration';
import { MatchParticipantActions } from './MatchParticipantActions';
import { MatchManagementUnavailable } from './MatchManagementUnavailable';
import type { ManagementErrorCode } from './match-management-model';
import type { CommunityJoin } from './MatchCommunityJoin';
import { MatchJoinBar, type JoinPlacement } from './match-join-bar';

// PAF-5.5: the player's own registration on the match detail screen. Without a
// place or request it is the sticky bar alone; afterwards a status card (pending,
// accepted, declined, expired, left, removed) with the action in the bar.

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
>;

export function matchRegistrationCutoffPassed(
  event: Pick<MatchRegistrationEvent, 'registration_cutoff_at'>,
  now: number
): boolean {
  const target = Date.parse(event.registration_cutoff_at);
  return Number.isFinite(target) && target <= now;
}

function eventCounts(event: MatchRegistrationEvent) {
  return matchEventCounts(event);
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
  action: MatchRegistrationAction
): MatchRegistrationAction {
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
  if (event.is_past || matchRegistrationCutoffPassed(event, now)) return 'closed';
  if (event.caller_eligibility === 'ranked_members_only') return 'ranked_members_only';
  if (matchRegistrationIsFull(event)) return 'full';
  if (event.caller_is_invited && event.visibility === 'invite_only') return 'invited';
  const eligibility = event.caller_eligibility;
  if (event.caller_requires_approval) return 'request';
  if (eligibility === 'out_of_range' || eligibility === 'nonmember') return 'request';
  if (eligibility === 'member') return 'join';
  return 'none';
}

function relativeWhen(language: string, iso: string | null, now: number): string | null {
  if (!iso) return null;
  const target = Date.parse(iso);
  if (!Number.isFinite(target)) return null;
  const formatter = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  const minutes = Math.round((target - now) / 60000);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, 'hour');
  return formatter.format(Math.round(hours / 24), 'day');
}

function clockTime(language: string, iso: string | null, timeZone: string): string | null {
  if (!iso) return null;
  const target = Date.parse(iso);
  if (!Number.isFinite(target)) return null;
  return new Intl.DateTimeFormat(language, { timeStyle: 'short', timeZone }).format(
    new Date(target)
  );
}

function cutoffLabel(language: string, iso: string | null, timeZone: string): string | null {
  if (!iso) return null;
  const target = Date.parse(iso);
  if (!Number.isFinite(target)) return null;
  return new Intl.DateTimeFormat(language, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone
  }).format(new Date(target));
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
  isOrganizer = false,
  invitationPending = false,
  placement,
  community,
  onRetry,
  children
}: {
  event: MatchRegistrationEvent;
  registration: MyMatchRegistration;
  unavailable?: ManagementErrorCode | null;
  isOrganizer?: boolean;
  /** A pending invitation owns the sticky bar (Accept / Decline), so Join / request steps aside (frame Fyhbv). */
  invitationPending?: boolean;
  placement: JoinPlacement;
  community: CommunityJoin;
  onRetry: () => void | Promise<void>;
  /** Lower-priority panels, rendered after the status card and before the sticky action bar. */
  children?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const eventId = event.event_id;
  const cutoffAt = event.registration_cutoff_at;
  const controller = useMatchRegistration({
    eventId,
    initialRegistration: registration,
    cutoffAt
  });
  const now = useState(() => Date.now())[0];
  const counts = eventCounts(event);
  const maximum = event.maximum_registrations;
  const waiting = waitingFor({ playing: counts.playing, maximum });
  const timeZone = event.timezone;

  const feedbackMessage = (() => {
    const feedback = controller.feedback;
    if (!feedback) return null;
    if (feedback.kind === 'accepted') return t('matchRegistration.feedback.accepted');
    if (feedback.kind === 'pending') return t('matchRegistration.feedback.pending');
    if (feedback.kind === 'offline') return t('matchRegistration.feedback.offline');
    return t(matchRegistrationErrorKey(feedback.code));
  })();

  const registrationAction = controller.cutoffReached
    ? 'closed'
    : matchRegistrationAction(event, now);
  const action = registrationChoice(event, registration, registrationAction);
  const matchButton = useRef<HTMLButtonElement>(null);
  const focused = useRef(false);
  // Joining the community is a step of its own: the match button that replaces it takes focus.
  useEffect(() => {
    if (focused.current || !community.joinedName) return;
    if (action !== 'join' && action !== 'request') return;
    focused.current = true;
    matchButton.current?.focus();
  }, [action, community.joinedName]);

  // An invited caller has no registration row yet: the invitation panel is all there is.
  const lowerPanels = <Fragment key="lower-panels">{children}</Fragment>;
  if (registration.state === 'none' && action === 'invited') return lowerPanels;

  const submitButton = (label: string, disabled: boolean) => (
    <Button onClick={controller.submit} disabled={disabled} busy={controller.pending}>
      {label}
    </Button>
  );
  const failure = controller.feedback?.kind === 'error' || controller.feedback?.kind === 'offline';
  const feedbackOutput = <FeedbackOutput message={feedbackMessage} failure={failure} />;
  // The one registration action (frames eYIgj, nNzWb, fo8Zn, SYMLa) sticks to the bottom: the existing
  // controller button is placed in the action bar by each state below, never duplicated or remounted.
  let cta: ReactNode = null;

  // Frame Fyhbv: an invited caller with no place yet answers in the sticky bar, so no Join / request
  // control competes with it.
  if (
    invitationPending &&
    registration.state === 'none' &&
    (action === 'join' || action === 'request')
  )
    return lowerPanels;

  let body: ReactNode;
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
  // Closed management actions must not erase the player's authoritative place,
  // terminal history, or the closed-registration summary for nonparticipants.
  // The state branches below already disable participation actions at cutoff.
  if (blocked && blocked !== 'closed')
    return (
      <>
        {unavailable !== 'cancelled' &&
          unavailable !== 'started' &&
          unavailable !== 'result_protected' && <MatchManagementUnavailable reason={blocked} />}
        {lowerPanels}
      </>
    );
  if (registration.state === 'none') {
    const offline = controller.online ? null : t('matchRegistration.feedback.offline');
    const communityMessage =
      community.feedback === 'joined'
        ? t('matches.detail.community.joined', { name: community.joinedName })
        : community.feedback === 'failed'
          ? t('matches.detail.community.failed')
          : community.feedback === 'offline'
            ? t('matchRegistration.feedback.offline')
            : null;
    return (
      <>
        {lowerPanels}
        <MatchJoinBar
          action={action}
          placement={placement}
          community={community}
          buttonRef={matchButton}
          busy={controller.pending}
          disabled={!controller.online}
          onSubmit={controller.submit}
          onRetry={onRetry}
          feedback={
            <FeedbackOutput
              message={feedbackMessage ?? offline ?? communityMessage}
              failure={failure || community.feedback === 'failed' || offline !== null}
            />
          }
        />
      </>
    );
  }
  if (registration.state === 'accepted') {
    const participation = registration.participation;
    const group = matchRegistrationGroup(registration.position);
    const reservePosition = matchRegistrationReservePosition(registration.position, counts.playing);
    // PAF-5 review F27: only an organizer decision carries `approved_at`. A
    // direct join (or the creator's own slot) must not borrow the approval badge
    // or an "Approved at …" sentence with a timestamp that does not exist.
    const approvedWhen = clockTime(i18n.language, registration.approved_at, timeZone);
    const isCreatorSlot = registration.registration_source === 'creator';
    const isApproved = !isCreatorSlot && approvedWhen !== null;
    const joinedWhen = clockTime(i18n.language, registration.accepted_at, timeZone) ?? '';
    const filling = participation === 'reserve' && waiting === 'group';
    const badgeLabel =
      participation === 'playing'
        ? isCreatorSlot
          ? t('matchRegistration.request.createdPlayingBadge', { group })
          : t('matchRegistration.request.joinedPlayingBadge', { group })
        : filling
          ? isCreatorSlot
            ? t('matchRegistration.request.createdFillingBadge')
            : t('matchRegistration.request.joinedFillingBadge')
          : participation === 'reserve'
            ? isCreatorSlot
              ? t('matchRegistration.request.createdReserveBadge', { position: reservePosition })
              : t('matchRegistration.request.joinedReserveBadge', { position: reservePosition })
            : t('matchRegistration.badges.reserveNotPlaying');
    const copy = filling
      ? t('matches.detail.fillingNotice')
      : isCreatorSlot
        ? t('matchRegistration.place.creatorCopy')
        : participation === 'reserve'
          ? t('matchRegistration.place.reserveCopy', { position: reservePosition })
          : participation === 'playing'
            ? isApproved
              ? t('matchRegistration.request.approvedPlayingCopy', { when: approvedWhen })
              : t('matchRegistration.request.joinedPlayingCopy', { when: joinedWhen })
            : t('matchRegistration.closed.detail');
    body = (
      <div {...stylex.props(s.body)}>
        <div {...stylex.props(s.badgeRow)}>
          <span {...stylex.props(s.placeBadge, !isOrganizer && s.positiveBadge)}>{badgeLabel}</span>
        </div>
        <p {...stylex.props(s.copy)}>{copy}</p>
        <FeedbackOutput
          message={feedbackMessage}
          failure={controller.feedback?.kind === 'error' || controller.feedback?.kind === 'offline'}
        />
        {registration.attempt_id && (
          <MatchParticipantActions
            key={`${eventId}:${registration.attempt_id}`}
            eventId={eventId}
            attemptId={registration.attempt_id}
            disabled={controller.cutoffReached || action === 'closed'}
          />
        )}
      </div>
    );
  } else if (
    registration.state === 'reconfirmation_excluded' ||
    (registration.state === 'reconfirmation_required' && action === 'closed')
  ) {
    body = (
      <output aria-live="polite" {...stylex.props(s.body)}>
        {t('matches.reconfirmation.excluded')}
      </output>
    );
  } else if (registration.state === 'reconfirmation_required') {
    body = (
      <div {...stylex.props(s.body)}>
        <StatusBadge>{t('matches.reconfirmation.requiredBadge')}</StatusBadge>
        <p>
          {t('matches.reconfirmation.deadline', {
            deadline: cutoffLabel(i18n.language, registration.registration_cutoff_at, timeZone)
          })}
        </p>
        <MatchParticipantActions
          eventId={eventId}
          attemptId={registration.attempt_id}
          disabled={controller.cutoffReached || action === 'closed'}
        />
      </div>
    );
  } else if (registration.state === 'withdrawn' && isOrganizer) {
    if (action === 'join' || action === 'request' || action === 'invited')
      cta = submitButton(t('matches.management.reenter'), controller.pending || !controller.online);
    body = (
      <div {...stylex.props(s.body)}>
        <div {...stylex.props(s.badgeRow)}>
          <span {...stylex.props(s.placeBadge, s.organizerBadge)}>
            {t('matchRegistration.place.organizerBadge')}
          </span>
        </div>
        <p {...stylex.props(s.copy)}>{t('matchRegistration.place.organizerCopy')}</p>
        {action === 'closed' && <p>{t('matches.management.errors.closed')}</p>}
        {action === 'full' && <p>{t('matchRegistration.full.copy', { maximum })}</p>}
        {!cta && feedbackOutput}
      </div>
    );
  } else if (registration.state === 'withdrawn' || registration.state === 'removed_by_creator') {
    if (action === 'join' || action === 'request' || action === 'invited')
      cta = submitButton(t('matches.management.reenter'), controller.pending || !controller.online);
    body = (
      <div {...stylex.props(s.body)}>
        <p {...stylex.props(s.copy)}>
          {t(
            registration.state === 'withdrawn'
              ? 'matches.management.withdrawn'
              : 'matches.management.removed'
          )}
        </p>
        {registration.removal_reason && (
          <p {...stylex.props(s.copy)}>
            {t('matches.management.removalReason', { reason: registration.removal_reason })}
          </p>
        )}
        {action === 'closed' && <p>{t('matches.management.errors.closed')}</p>}
        {action === 'full' && <p>{t('matchRegistration.full.copy', { maximum })}</p>}
        {!cta && feedbackOutput}
      </div>
    );
  } else if (registration.state === 'pending') {
    body = (
      <div {...stylex.props(s.body)}>
        <div {...stylex.props(s.badgeRow)}>
          <StatusBadge tone={registrationStateTone.pending}>
            {t('matchRegistration.request.pendingBadge')}
          </StatusBadge>
        </div>
        <p {...stylex.props(s.copy)}>{t('matchRegistration.request.pendingCopy')}</p>
        <p {...stylex.props(s.meta)}>
          {t('matchRegistration.request.pendingMeta', {
            when: relativeWhen(i18n.language, registration.requested_at, now)
          })}
        </p>
        <div {...stylex.props(s.actions)}>
          <ButtonLink to="/matches/$eventId" params={{ eventId }} variant="secondary">
            {t('matchRegistration.request.viewMatch')}
          </ButtonLink>
        </div>
        <FeedbackOutput
          message={feedbackMessage}
          failure={controller.feedback?.kind === 'error' || controller.feedback?.kind === 'offline'}
        />
        <p {...stylex.props(s.note)}>{t('matchRegistration.request.note')}</p>
      </div>
    );
  } else if (
    (registration.state === 'rejected' || registration.state === 'expired') &&
    action === 'join'
  ) {
    cta = submitButton(
      t('matchRegistration.join.button'),
      controller.pending || !controller.online
    );
    body = (
      <div {...stylex.props(s.body)}>
        <p {...stylex.props(s.copy)}>{t('matchRegistration.place.openCopy')}</p>
      </div>
    );
  } else if (
    action === 'closed' &&
    (registration.state === 'expired' || registration.state === 'rejected')
  ) {
    body = (
      <div {...stylex.props(s.body)}>
        <div {...stylex.props(s.badgeRow)}>
          <StatusBadge tone={registrationActionTone.closed}>
            {t('matchRegistration.closed.badge')}
          </StatusBadge>
        </div>
        <p {...stylex.props(s.copy)}>
          {t('matchRegistration.place.closedCopy', {
            playing: counts.playing,
            reserve: counts.reserveNotPlaying
          })}
        </p>
        <p {...stylex.props(s.copy)}>{t('matchRegistration.place.closedNote')}</p>
      </div>
    );
  } else if (registration.state === 'rejected') {
    if (action === 'request' || action === 'join')
      cta = submitButton(
        t('matchRegistration.request.requestAgain'),
        controller.pending || !controller.online
      );
    body = (
      <div {...stylex.props(s.body)}>
        <div {...stylex.props(s.badgeRow)}>
          <StatusBadge tone={registrationStateTone.rejected}>
            {t('matchRegistration.request.declinedBadge')}
          </StatusBadge>
        </div>
        <p {...stylex.props(s.copy)}>{t('matchRegistration.request.declinedCopy')}</p>
        <div {...stylex.props(s.actions)}>
          <ButtonLink to="/matches/$eventId" params={{ eventId }} variant="secondary">
            {t('matchRegistration.request.viewMatch')}
          </ButtonLink>
        </div>
        {!cta && feedbackOutput}
        <p {...stylex.props(s.note)}>{t('matchRegistration.request.note')}</p>
      </div>
    );
  } else if (registration.state === 'expired') {
    body = (
      <div {...stylex.props(s.body)}>
        <div {...stylex.props(s.badgeRow)}>
          <StatusBadge tone={registrationStateTone.expired}>
            {t('matchRegistration.request.expiredBadge')}
          </StatusBadge>
        </div>
        <p {...stylex.props(s.copy)}>{t('matchRegistration.request.expiredCopy')}</p>
        <div {...stylex.props(s.actions)}>
          <ButtonLink to="/matches/$eventId" params={{ eventId }} variant="secondary">
            {t('matchRegistration.request.viewMatchHistory')}
          </ButtonLink>
        </div>
        <FeedbackOutput
          message={feedbackMessage}
          failure={controller.feedback?.kind === 'error' || controller.feedback?.kind === 'offline'}
        />
        <p {...stylex.props(s.note)}>{t('matchRegistration.request.note')}</p>
      </div>
    );
  } else {
    body = (
      <div {...stylex.props(s.body)}>
        <p {...stylex.props(s.counts)}>
          {counts.accepted} {t('matches.detail.accepted')}
        </p>
        <FeedbackOutput
          message={feedbackMessage}
          failure={controller.feedback?.kind === 'error' || controller.feedback?.kind === 'offline'}
        />
      </div>
    );
  }

  return (
    <>
      <section
        aria-labelledby="match-registration-heading"
        {...stylex.props(s.panel, registration.state === 'accepted' && !isOrganizer && s.positive)}
      >
        <header {...stylex.props(s.header)}>
          <h2 id="match-registration-heading" tabIndex={-1} {...stylex.props(s.title)}>
            {t('matchRegistration.place.title')}
          </h2>
        </header>
        {body}
        {!controller.online && (
          <output aria-live="polite" {...stylex.props(s.status)}>
            {t('matchRegistration.feedback.offline')}
          </output>
        )}
      </section>
      {lowerPanels}
      {cta && !(invitationPending && (action === 'join' || action === 'request')) && (
        <StickyActions data-match-action-bar="" xstyle={shell.actionBar}>
          {cta}
          {feedbackOutput}
        </StickyActions>
      )}
    </>
  );
}
