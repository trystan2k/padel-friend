import * as stylex from '@stylexjs/stylex';
import { Button } from '../../components/ui/Button/Button';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TopBar, TopBarAction } from '../../components/ui/TopBar/TopBar';
import { useEffect, useRef, useState } from 'react';
import { MatchEditPage } from './MatchEditPage';
import { useRouteRefresh } from '../../lib/use-route-refresh';
import { MatchReconfirmationPanel } from './MatchReconfirmationPanel';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import {
  canRegisterAgain,
  matchRegistrationAction,
  matchRegistrationIsFull,
  MatchRegistrationPanel,
  registrationChoice
} from './MatchRegistrationPanel';
import {
  INVITATION_STATUS_ID,
  MatchInvitationBar,
  MatchInvitationFact,
  useInvitationFact,
  useMatchInvitationAnswer
} from './MatchInvitationPanel';
import { invitationStage } from './match-invitation-stage';
import { answerEffect } from './place-request-rules';
import { invitationPlaceCopy } from './place-request-copy';
import { MATCH_INVITATION_ERROR_COPY } from './match-invitation-model';
import { weekdayDeadline } from './match-detail-format';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { MatchPairsSection } from './MatchPairsSection';
import { MatchOrganizerActions } from './MatchOrganizerActions';
import {
  MatchManagementUnavailable,
  managementUnavailableReason
} from './MatchManagementUnavailable';
import type { ManagementParticipant, MatchEventManagement } from './match-management-model';
import type { MatchInvitation } from './match-invitation-model';
import { PlaceRequestsEntry, type PlaceRequestCounts } from './PlaceRequestsEntry';
import { useAwaitingRead } from './awaiting-result-read';
import { AwaitingReadNote } from './AwaitingReadNote';
import type { MatchEventDetail } from './match-contracts';
import type { MatchRosterEntry, MyMatchRegistration } from './match-registration-model';
import {
  canFormGroup,
  forecastPlace,
  heroGroup,
  rosterGroups,
  signUpClosed
} from './match-detail-model';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import { communityHoldsPlace, FindAnotherMatch } from './match-join-bar';
import { useCommunityJoin, type MatchCommunity } from './MatchCommunityJoin';
import { MatchOverview } from './MatchOverview';
import { MatchRegistrationLoadError, MatchUnavailable } from './MatchReadFailure';
import { MatchChangeOfPlans, MatchOrganizerRole, MatchPlaceStatus } from './MatchPlaceStatus';
import { MatchStatusBanner } from './MatchStatusBanner';
import { MatchResultDetail } from './MatchResultDetail';
import type { SettledDecision } from './DisputeDecisionPage';
import type { ResultProposal } from './match-result-model';
import { shareLink } from '../../lib/share-link';
import type { ResultCorrectionsData } from './MatchResultCorrections';

/** What others did shows on return to the page, whatever state the match is in. */
function MatchRefresh({ eventId }: { eventId: string }) {
  useRouteRefresh({ scope: `match:${eventId}` });
  return null;
}

export function MatchDetailPage({
  event,
  loadError = false,
  onRetry = () => undefined,
  sharePlatform,
  registration = null,
  registrationError = false,
  callerLevel = null,
  isCreator = false,
  requests = null,
  requestsError = false,
  roster = null,
  invitation = null,
  community = null,
  managementParticipants = [],
  managementError = false,
  management = null,
  proposals = [],
  proposalsError = false,
  proposalsForbidden = false,
  corrections,
  disputeSettled,
  selectedResultGroup
}: {
  event: MatchEventDetail | null;
  loadError?: boolean;
  onRetry?: () => void | Promise<void>;
  sharePlatform?: Pick<Navigator, 'share' | 'clipboard'>;
  registration?: MyMatchRegistration | null;
  registrationError?: boolean;
  callerLevel?: number | null;
  isCreator?: boolean;
  /** The organizer's place requests; null for everybody else. */
  requests?: PlaceRequestCounts | null;
  requestsError?: boolean;
  roster?: MatchRosterEntry[] | null;
  invitation?: MatchInvitation | null;
  /** Read only for a members-only match with registration open. */
  community?: MatchCommunity | null;
  managementParticipants?: ManagementParticipant[];
  /** The organizer's own read of the players failed. */
  managementError?: boolean;
  management?: MatchEventManagement | null;
  proposals?: ResultProposal[];
  proposalsError?: boolean;
  proposalsForbidden?: boolean;
  corrections?: ResultCorrectionsData;
  disputeSettled?: SettledDecision;
  selectedResultGroup?: number;
}) {
  const { t, i18n } = useTranslation();
  const editTrigger = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  // A result just sent from here is not on screen yet.
  const awaiting = useAwaitingRead(event?.event_id ?? '', event?.as_of ?? '');
  const wasEditing = useRef(false);
  // Leaving the edit page returns focus to its trigger (or the page heading when it is gone).
  useEffect(() => {
    if (wasEditing.current && !editing)
      (editTrigger.current ?? document.getElementById('match-detail-heading'))?.focus();
    wasEditing.current = editing;
  }, [editing]);
  // The server's time of the read: a device clock that is wrong closes nothing.
  const asOf = event ? Date.parse(event.as_of) : 0;
  const [feedback, setFeedback] = useState<{ id: string; copied: boolean; failed: boolean } | null>(
    null
  );
  const eventId = event?.event_id ?? '';
  const answer = useMatchInvitationAnswer(eventId, invitation);
  const stage =
    event && invitation && answer.status
      ? invitationStage({ invitation, status: answer.status, registration, event })
      : null;
  const effect = event ? answerEffect(event) : null;
  // Why a yes can't work now; ranked membership matters only while there is room.
  const obstacle =
    !event || stage?.kind !== 'invited'
      ? undefined
      : matchRegistrationIsFull(event)
        ? ('full' as const)
        : event.caller_eligibility === 'ranked_members_only'
          ? ('ranked_members_only' as const)
          : undefined;
  const deadline = event
    ? weekdayDeadline(
        event.as_of,
        event.registration_cutoff_at,
        i18n.resolvedLanguage ?? i18n.language,
        event.timezone
      )
    : '';
  const invitationPending = stage?.kind === 'invited';
  const declined = stage?.kind === 'declined';
  const again =
    event && registration && event.status !== 'cancelled'
      ? canRegisterAgain(
          registration,
          registrationChoice(event, registration, matchRegistrationAction(event, asOf), declined)
        )
      : false;
  const action =
    event && registration && event.status !== 'cancelled'
      ? registrationChoice(event, registration, matchRegistrationAction(event, asOf), declined)
      : null;
  const invitationFact = useInvitationFact(stage, invitation?.inviter_name ?? null, {
    place:
      !event || obstacle === 'ranked_members_only'
        ? t(MATCH_INVITATION_ERROR_COPY.ranked_members_only)
        : effect
          ? invitationPlaceCopy(t, effect, event.caller_requires_approval)
          : '',
    deadline,
    canJoin: action === 'join' || action === 'request',
    closed: event !== null && signUpClosed(event)
  });
  // After an answer the new status is said once, and takes the focus the buttons left.
  const [spoken, setSpoken] = useState('');
  const followed = useRef(0);
  const factText = invitationFact
    ? [invitationFact.title, invitationFact.meta].filter(Boolean).join('. ')
    : null;
  useEffect(() => {
    if (answer.settled === followed.current || invitationPending) return;
    followed.current = answer.settled;
    const target =
      document.getElementById(INVITATION_STATUS_ID) ??
      document.getElementById('match-registration-heading') ??
      document.getElementById('match-detail-heading');
    target?.focus();
    setSpoken(factText ?? target?.textContent ?? '');
  }, [answer.settled, invitationPending, factText]);
  const communityJoin = useCommunityJoin(community, event?.community_name ?? '');
  const canonical =
    typeof window === 'undefined'
      ? `/matches/${eventId}`
      : new URL(`/matches/${eventId}`, window.location.origin).toString();
  const copied = feedback?.id === eventId && feedback.copied;
  const shareError = feedback?.id === eventId && feedback.failed;
  if (!event) return <MatchUnavailable loadError={loadError} onRetry={onRetry} />;
  const unavailable =
    event.status === 'cancelled' ? 'cancelled' : managementUnavailableReason(management);
  async function share() {
    setFeedback({ id: eventId, copied: false, failed: false });
    try {
      const platform = sharePlatform ?? (typeof window === 'undefined' ? null : window.navigator);
      if (!platform) throw new Error('SHARE_UNAVAILABLE');
      const result = await shareLink(canonical, platform);
      setFeedback({ id: eventId, copied: result === 'copied', failed: false });
    } catch {
      setFeedback({ id: eventId, copied: false, failed: true });
    }
  }
  // The edit flow is a page of its own: persistent actions, no modal over the detail.
  if (editing && management && !unavailable)
    return (
      <MatchEditPage event={event} version={management.version} onClose={() => setEditing(false)} />
    );
  // A failed read is never "no result yet": only a read that found nothing shows the started page.
  const resultUnread =
    proposalsError && event.is_past && event.result_summary.expected_group_count > 0;
  if ((proposals.length > 0 || resultUnread) && event.status !== 'cancelled' && !proposalsForbidden)
    return (
      <MatchResultDetail
        event={event}
        proposals={proposals}
        canRecord={management?.correction.available === true}
        onRefresh={onRetry}
        proposalsError={proposalsError}
        corrections={corrections}
        settled={disputeSettled}
        selectedGroup={selectedResultGroup}
      />
    );
  const cancelled = event.status === 'cancelled';
  // Frame iXRPp: nothing about getting or leaving a place; only the result is left to do.
  const started = event.is_past && !cancelled;
  const joined =
    registration?.state === 'accepted' || registration?.state === 'reconfirmation_required';
  const callerOrder = registration?.state === 'accepted' ? registration.accepted_order : null;
  // The invitation's own page (frames Fyhbv, c27ucrt, c37x0cg, c4aviyi). A waiting player keeps
  // the waiting screen, and a started or withdrawn one only its line.
  const invitationPage =
    !started && stage !== null && stage.kind !== 'waiting' && stage.kind !== 'cancelled';
  const accepted = stage?.kind === 'in' || stage?.kind === 'filling';
  const levelFits =
    !event.restriction_enabled ||
    event.min_level === null ||
    event.max_level === null ||
    (callerLevel !== null && callerLevel >= event.min_level && callerLevel <= event.max_level);
  // A refused or closed management read blocks the button; "closed" is the panel's own state. A
  // started match refuses every command to every reader, and still owes them what became of them.
  const blocked = !started && unavailable !== null && unavailable !== 'closed';
  const newcomer = (registration?.state === 'none' || again) && !invitationPending && !blocked;
  const canAct = newcomer && (action === 'join' || action === 'request');
  const forCommunity = newcomer && action === 'ranked_members_only';
  const forecast = forecastPlace(event);
  const groups =
    roster === null
      ? null
      : rosterGroups({
          roster,
          participants: managementParticipants,
          accepted: event.accepted_count,
          maximum: event.maximum_registrations ?? null,
          closed: signUpClosed(event),
          callerOrder
        });
  const hero = groups && !cancelled ? heroGroup(groups, callerOrder) : null;
  // Pairs follow the player list: only its readers see them.
  const canManagePairs = management?.is_organizer === true && !event.is_past;
  const pairsVisible =
    !cancelled &&
    event.team_assignment_mode === 'PREDEFINED_TEAMS' &&
    (registration?.state === 'accepted' || management?.is_organizer === true);
  // Their place or request is drawn below the hero; a refused read says why there instead.
  const placed = registration !== null && !cancelled && !registrationError && !blocked;
  const waiting =
    placed && !started && registration.state === 'pending' && !signUpClosed(event)
      ? { requestedAt: registration.requested_at }
      : null;
  const organizerAway =
    isCreator &&
    (registration?.state === 'withdrawn' || registration?.state === 'removed_by_creator');
  // The accepted frames keep Share in the top bar.
  const inBar =
    !accepted &&
    placed &&
    !started &&
    registration.state === 'accepted' &&
    registration.participation !== 'reserve_not_playing';
  const shareFeedback = (
    <>
      {copied && (
        <output {...stylex.props(shell.shareStatus, !inBar && shell.shareOutside)}>
          {t('matches.detail.copied')}
        </output>
      )}
      {shareError && (
        <div role="alert" {...stylex.props(shell.shareStatus, !inBar && shell.shareOutside)}>
          <p {...stylex.props(shell.shareText)}>{t('matches.detail.copyFailed')}</p>
          <p {...stylex.props(shell.shareLink)}>{canonical}</p>
        </div>
      )}
    </>
  );
  const pairs = pairsVisible && (
    <MatchPairsSection
      eventId={eventId}
      roster={roster}
      participants={managementParticipants}
      callerOrder={callerOrder}
      canManage={canManagePairs}
      courtAbove={hero?.number}
    />
  );
  // The way to the place requests: below the hero while some wait for an answer, further down
  // afterwards. A match that never had one shows nothing.
  const requestsShown =
    isCreator &&
    !cancelled &&
    !started &&
    (!unavailable || unavailable === 'closed') &&
    (requestsError || (requests !== null && requests.open + requests.answered > 0));
  const requestsWaiting = requests !== null && requests.open > 0 && !signUpClosed(event);
  const requestsEntry = requestsShown && (
    <PlaceRequestsEntry eventId={eventId} counts={requests} waiting={requestsWaiting} />
  );
  // The organizer's tools, after everything a player reads; setting pairs sits below the hero.
  const lowerPanels = (
    <>
      {placed && (
        <MatchChangeOfPlans
          event={event}
          registration={registration}
          // A playing group says who can play (frame c27ucrt); a filling one, whose place it is
          // (frame CUYgo).
          body={
            accepted
              ? t(`matches.invitations.leaveBody${stage.kind === 'in' ? 'Playing' : ''}`, {
                  deadline
                })
              : undefined
          }
        />
      )}
      {managementError && !cancelled && (
        <LoadError
          title={t('matches.management.errors.unavailable')}
          headingLevel={2}
          afterAction
          onRetry={onRetry}
        />
      )}
      {!canManagePairs && pairs}
      {management && (!unavailable || unavailable === 'closed') && (
        <MatchOrganizerActions
          eventId={eventId}
          management={management}
          participants={managementParticipants}
        />
      )}
      {management?.actions.edit.allowed && (
        <Button size="md" ref={editTrigger} onClick={() => setEditing(true)}>
          {t('matches.management.edit.title')}
        </Button>
      )}
    </>
  );
  // The hero's "Closed" pill and the started page already say these.
  const saidAbove =
    (started && (unavailable === 'started' || unavailable === 'closed')) ||
    (!cancelled && unavailable === 'closed' && signUpClosed(event));
  const banner =
    unavailable &&
    !saidAbove &&
    (!registration ||
      cancelled ||
      unavailable === 'closed' ||
      (management && (unavailable === 'started' || unavailable === 'result_protected')))
      ? unavailable
      : null;
  return (
    <main data-route-chrome="navigation" {...stylex.props(stylex.defaultMarker(), shell.page)}>
      <TopBar
        title={t(`matches.${invitationPending ? 'invitations' : 'detail'}.barTitle`)}
        // The page's only `h1` is the hero's start time and venue.
        titleAs="p"
        back={{ to: '/matches', label: t('matches.back') }}
        trailing={
          inBar ||
          (invitationPage &&
            (stage?.kind === 'invited' || stage?.kind === 'expired')) ? undefined : (
            <TopBarAction aria-label={t('matches.detail.share')} onClick={() => void share()}>
              {t('matches.detail.shareShort')}
            </TopBarAction>
          )
        }
      />
      {!inBar && shareFeedback}
      {event && <MatchRefresh eventId={eventId} />}
      <div {...stylex.props(shell.groups)}>
        {proposalsError && (
          <section role="alert">
            <p>{t('matches.results.errors.unavailable')}</p>
            <Button variant="secondary" size="sm" onClick={onRetry}>
              {t('matches.results.reload')}
            </Button>
          </section>
        )}
        {banner &&
          (banner === 'closed' ||
          banner === 'started' ||
          banner === 'cancelled' ||
          banner === 'result_protected' ? (
            <MatchStatusBanner variant={banner} />
          ) : (
            <MatchManagementUnavailable reason={banner} />
          ))}
        <MatchOverview
          event={event}
          groups={groups}
          callerOrder={callerOrder}
          callerLevel={callerLevel}
          joined={joined}
          organizerPlays={isCreator && joined && !started}
          forecast={forecast}
          canAct={canAct}
          // After a decline the place is drawn as free, not as the caller's (frame c37x0cg).
          showClaim={
            !declined &&
            (canAct || (forCommunity && communityHoldsPlace(communityJoin.state, levelFits)))
          }
          pairsVisible={pairsVisible}
          communityName={
            forCommunity && communityJoin.state.kind !== 'read_failed'
              ? 'name' in communityJoin.state
                ? communityJoin.state.name
                : event.community_name
              : null
          }
          full={
            registration !== null &&
            !joined &&
            registration.state !== 'pending' &&
            matchRegistrationIsFull(event)
          }
          onRetry={onRetry}
          canManagePlayers={management?.actions.remove.allowed === true}
          waiting={waiting}
          role={
            placed && organizerAway ? (
              <MatchOrganizerRole
                note={
                  action === 'closed' && !started
                    ? t('matches.management.errors.closed')
                    : action === 'full'
                      ? t('matchRegistration.full.copy', { maximum: event.maximum_registrations })
                      : undefined
                }
              />
            ) : undefined
          }
          afterVenue={!requestsWaiting && requestsEntry}
          invitation={invitationPage ? stage : null}
          invitationFact={
            invitationFact &&
            stage?.kind !== 'waiting' && <MatchInvitationFact fact={invitationFact} />
          }
          waitingTitle={
            stage?.kind === 'waiting' ? t('matches.invitations.organizerDecides') : undefined
          }
        >
          {requestsWaiting && requestsEntry}
          {canManagePairs && pairs}
          {placed && (
            <MatchPlaceStatus
              key={event.event_id}
              event={event}
              registration={registration}
              isOrganizer={isCreator}
              canRegisterAgain={again}
              toldByInvitation={accepted}
              paired={
                hero !== null &&
                hero.players.some((player) => player.accepted_order === callerOrder) &&
                hero.players.every((player) => player.planned_team !== undefined)
              }
            />
          )}
          {!cancelled && !started && !unavailable && (
            <MatchReconfirmationPanel
              key={`${eventId}:${event.reconfirmation_generation ?? 0}`}
              event={event}
              registration={registration}
              participants={managementParticipants}
              isCreator={isCreator}
              change={management?.consent_change ?? null}
            />
          )}
        </MatchOverview>
        {registrationError ? (
          <>
            <MatchRegistrationLoadError onRetry={onRetry} />
            {lowerPanels}
          </>
        ) : registration && !cancelled && !started ? (
          <MatchRegistrationPanel
            event={event}
            registration={registration}
            unavailable={unavailable}
            onShare={inBar ? () => void share() : undefined}
            shareStatus={shareFeedback}
            invitationPending={invitationPending}
            invitationUnread={invitation === null}
            invitationEnded={declined || stage?.kind === 'expired' ? stage?.kind : undefined}
            placement={{
              forecast,
              completes: forecast?.kind === 'group' && event.reserve_count === 3,
              fittingLevel:
                event.restriction_enabled &&
                event.min_level !== null &&
                event.max_level !== null &&
                event.caller_eligibility === 'member'
                  ? callerLevel
                  : null,
              levelFits,
              formable: canFormGroup(event.maximum_registrations ?? null)
            }}
            community={communityJoin}
            onRetry={onRetry}
          >
            {lowerPanels}
          </MatchRegistrationPanel>
        ) : (
          lowerPanels
        )}
        {started && management?.correction.available && (
          <StickyActions
            data-match-action-bar=""
            helper={awaiting ? <AwaitingReadNote /> : t('matches.detail.action.started')}
            xstyle={shell.actionBar}
          >
            <ButtonLink
              disabled={awaiting}
              to="/matches/$eventId/record"
              params={{ eventId: management.correction.event_id }}
              search={{ correctionProposalId: undefined, groupNumber: undefined }}
            >
              {t('matches.results.title')}
            </ButtonLink>
          </StickyActions>
        )}
        {cancelled && (
          <StickyActions data-match-action-bar="" xstyle={shell.actionBar}>
            <FindAnotherMatch />
          </StickyActions>
        )}
        {invitationPending && (
          <MatchInvitationBar
            answer={answer}
            obstacle={obstacle}
            final={event.visibility !== 'community_open'}
            approval={event.caller_requires_approval}
            deadline={deadline}
          />
        )}
      </div>
      <output aria-live="polite" {...stylex.props(accessibilityStyles.visuallyHidden)}>
        {spoken}
      </output>
    </main>
  );
}
