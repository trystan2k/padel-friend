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
import { MatchInvitationPanel } from './MatchInvitationPanel';
import { MatchPairsSection } from './MatchPairsSection';
import { MatchOrganizerActions } from './MatchOrganizerActions';
import {
  MatchManagementUnavailable,
  managementUnavailableReason
} from './MatchManagementUnavailable';
import type { ManagementParticipant, MatchEventManagement } from './match-management-model';
import type { MatchInvitation } from './match-invitation-model';
import { MatchRequestQueue } from './MatchRequestQueue';
import type { MatchEventDetail } from './match-contracts';
import type {
  MatchRegistrationQueue,
  MatchRosterEntry,
  MyMatchRegistration
} from './match-registration-model';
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
import type { ResultProposal } from './match-result-model';
import type { ResultCorrectionsData } from './MatchResultCorrections';

/** The share sheet, else the clipboard. Closing the sheet is a choice, not a failure. */
export async function shareMatchLink(
  url: string,
  platform: { share?: Navigator['share']; clipboard?: Pick<Clipboard, 'writeText'> }
) {
  if (platform.share) {
    try {
      await platform.share({ url });
      return 'shared' as const;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'dismissed' as const;
      if (!platform.clipboard) throw error;
    }
  }
  if (!platform.clipboard) throw new Error('SHARE_UNAVAILABLE');
  await platform.clipboard.writeText(url);
  return 'copied' as const;
}

/** A result recorded elsewhere replaces the started page without a reload. */
function StartedRefresh({ eventId }: { eventId: string }) {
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
  queue = null,
  queueError = false,
  roster = null,
  invitation = null,
  community = null,
  managementParticipants = [],
  managementError = false,
  management = null,
  proposals = [],
  proposalsError = false,
  proposalsForbidden = false,
  corrections
}: {
  event: MatchEventDetail | null;
  loadError?: boolean;
  onRetry?: () => void | Promise<void>;
  sharePlatform?: Pick<Navigator, 'share' | 'clipboard'>;
  registration?: MyMatchRegistration | null;
  registrationError?: boolean;
  callerLevel?: number | null;
  isCreator?: boolean;
  queue?: MatchRegistrationQueue | null;
  queueError?: boolean;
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
}) {
  const { t } = useTranslation();
  const editTrigger = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const wasEditing = useRef(false);
  // Leaving the edit page returns focus to its trigger (or the page heading when it is gone).
  useEffect(() => {
    if (wasEditing.current && !editing)
      (editTrigger.current ?? document.getElementById('match-detail-heading'))?.focus();
    wasEditing.current = editing;
  }, [editing]);
  const [asOf] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<{ id: string; copied: boolean; failed: boolean } | null>(
    null
  );
  // The sticky action bar's mount point: the invitation controller renders Accept / Decline there (Fyhbv).
  const [actionBarSlot, setActionBarSlot] = useState<HTMLElement | null>(null);
  const eventId = event?.event_id ?? '';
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
      const result = await shareMatchLink(canonical, platform);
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
      />
    );
  const cancelled = event.status === 'cancelled';
  // Frame iXRPp: nothing about getting or leaving a place; only the result is left to do.
  const started = event.is_past && !cancelled;
  const joined =
    registration?.state === 'accepted' || registration?.state === 'reconfirmation_required';
  const callerOrder = registration?.state === 'accepted' ? registration.accepted_order : null;
  // Once started, only an invitation that ended without a place is still worth telling.
  const invitationShown =
    !cancelled &&
    (!started ||
      invitation?.effective_status === 'declined' ||
      invitation?.effective_status === 'expired');
  // An invited caller answers the invitation in the sticky bar, so no Join / request action competes with it.
  const invitationPending = invitationShown && invitation?.effective_status === 'pending';
  const levelFits =
    !event.restriction_enabled ||
    event.min_level === null ||
    event.max_level === null ||
    (callerLevel !== null && callerLevel >= event.min_level && callerLevel <= event.max_level);
  // The server never flags the organizer for approval, yet outside the range it only takes a
  // request from them.
  const ownApproval = event.caller_eligibility === 'creator' && !levelFits;
  const asCaller = ownApproval ? { ...event, caller_requires_approval: true } : event;
  const action =
    registration && !cancelled
      ? registrationChoice(asCaller, registration, matchRegistrationAction(asCaller, asOf))
      : null;
  // A refused or closed management read blocks the button; "closed" is the panel's own state. A
  // started match refuses every command to every reader, and still owes them what became of them.
  const blocked = !started && unavailable !== null && unavailable !== 'closed';
  const again = registration !== null && action !== null && canRegisterAgain(registration, action);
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
  const organizerAway =
    isCreator &&
    (registration?.state === 'withdrawn' || registration?.state === 'removed_by_creator');
  const inBar =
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
  // The organizer's tools, after everything a player reads.
  const lowerPanels = (
    <>
      {placed && <MatchChangeOfPlans event={event} registration={registration} />}
      {managementError && !cancelled && (
        <LoadError
          title={t('matches.management.errors.unavailable')}
          headingLevel={2}
          afterAction
          onRetry={onRetry}
        />
      )}
      {pairsVisible && (
        <MatchPairsSection
          eventId={eventId}
          roster={roster}
          participants={managementParticipants}
          callerOrder={callerOrder}
          canManage={canManagePairs}
          courtAbove={hero?.number}
        />
      )}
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
      {isCreator && !cancelled && !unavailable && (
        <MatchRequestQueue
          eventId={eventId}
          queue={queue}
          minLevel={event.min_level}
          maxLevel={event.max_level}
          error={queueError}
          onRetry={onRetry}
        />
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
        title={t('matches.detail.barTitle')}
        // The page's only `h1` is the hero's start time and venue.
        titleAs="p"
        back={{ to: '/matches', label: t('matches.back') }}
        trailing={
          inBar ? undefined : (
            <TopBarAction aria-label={t('matches.detail.share')} onClick={() => void share()}>
              {t('matches.detail.shareShort')}
            </TopBarAction>
          )
        }
      />
      {!inBar && shareFeedback}
      {started && <StartedRefresh eventId={eventId} />}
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
          forecast={forecast}
          canAct={canAct && !ownApproval}
          showClaim={
            (canAct && !ownApproval) ||
            (forCommunity && communityHoldsPlace(communityJoin.state, levelFits))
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
        >
          {placed && (
            <MatchPlaceStatus
              key={event.event_id}
              event={event}
              registration={registration}
              isOrganizer={isCreator}
              canRegisterAgain={again}
              requestsShown={isCreator && !unavailable && (queue !== null || queueError)}
              paired={
                hero !== null &&
                hero.players.some((player) => player.accepted_order === callerOrder) &&
                hero.players.every((player) => player.planned_team !== undefined)
              }
            />
          )}
          {/* D3: the public-guest frames are reused for signed-in states only; this route stays under _protected. */}
          {invitation && invitationShown && (
            <MatchInvitationPanel
              key={event.event_id}
              eventId={event.event_id}
              invitation={invitation}
              timezone={event.timezone}
              pendingApproval={registration?.state === 'pending'}
              obstacle={
                matchRegistrationIsFull(event)
                  ? 'full'
                  : event.caller_eligibility === 'ranked_members_only'
                    ? 'ranked_members_only'
                    : undefined
              }
              actionSlot={actionBarSlot}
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
            event={asCaller}
            registration={registration}
            unavailable={unavailable}
            onShare={inBar ? () => void share() : undefined}
            shareStatus={shareFeedback}
            invitationPending={invitationPending}
            invitationUnread={invitation === null}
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
              ownApproval,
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
            helper={t('matches.detail.action.started')}
            xstyle={shell.actionBar}
          >
            <ButtonLink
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
        {invitationPending && <div ref={setActionBarSlot} {...stylex.props(shell.barSlot)} />}
      </div>
    </main>
  );
}
