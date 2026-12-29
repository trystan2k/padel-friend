import * as stylex from '@stylexjs/stylex';
import { Button } from '../../components/ui/Button/Button';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TopBar, TopBarAction } from '../../components/ui/TopBar/TopBar';
import { useEffect, useRef, useState } from 'react';
import { MatchEditPage } from './MatchEditPage';
import { MatchReconfirmationPanel } from './MatchReconfirmationPanel';
import { useTranslation } from 'react-i18next';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import {
  canRegisterAgain,
  matchRegistrationAction,
  matchRegistrationIsFull,
  MatchRegistrationPanel,
  registrationChoice
} from './MatchRegistrationPanel';
import { MatchInvitationPanel } from './MatchInvitationPanel';
import { MatchRosterCard } from './MatchRosterCard';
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
import { matchesStyles as s } from './matches.styles';
import { eventWaitingFor } from './match-card-model';
import { forecastPlace, heroGroup, rosterGroups, signUpClosed } from './match-detail-model';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import { FindAnotherMatch } from './match-join-bar';
import { useCommunityJoin, type MatchCommunity } from './MatchCommunityJoin';
import { MatchOverview } from './MatchOverview';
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
  if (!event)
    return (
      <main {...stylex.props(s.page)}>
        {loadError ? (
          <LoadError title={t('matches.error')} headingLevel={1} onRetry={onRetry} />
        ) : (
          <output>{t('matches.unavailable')}</output>
        )}
        <TextLink to="/matches">{t('matches.back')}</TextLink>
      </main>
    );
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
  if (
    (proposals.length > 0 || (event.result_summary.expected_group_count > 0 && event.is_past)) &&
    event.status !== 'cancelled' &&
    !proposalsForbidden
  )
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
  const resultEntry =
    management?.correction.available && event.is_past && event.status !== 'cancelled';
  const cancelled = event.status === 'cancelled';
  const joined =
    registration?.state === 'accepted' || registration?.state === 'reconfirmation_required';
  const callerOrder = registration?.state === 'accepted' ? registration.accepted_order : null;
  // An invited caller answers the invitation in the sticky bar, so no Join / request action competes with it.
  const invitationPending =
    invitation !== null && !cancelled && invitation.effective_status === 'pending';
  const action =
    registration && !cancelled
      ? registrationChoice(event, registration, matchRegistrationAction(event, asOf))
      : null;
  // A refused or closed management read blocks the button; "closed" is the panel's own state.
  const blocked = unavailable !== null && unavailable !== 'closed';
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
  const canRemove = management?.actions.remove.allowed === true && !cancelled;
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
    registration.state === 'accepted' &&
    registration.participation !== 'reserve_not_playing';
  const shareFeedback = (
    <>
      {copied && <output {...stylex.props(shell.shareStatus)}>{t('matches.detail.copied')}</output>}
      {shareError && (
        <div role="alert" {...stylex.props(shell.shareStatus)}>
          <p {...stylex.props(shell.shareText)}>{t('matches.detail.copyFailed')}</p>
          <p {...stylex.props(shell.shareLink)}>{canonical}</p>
        </div>
      )}
    </>
  );
  // The organizer's tools and the player list, after everything a player reads.
  const lowerPanels = (
    <>
      {placed && <MatchChangeOfPlans event={event} registration={registration} />}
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
      {canRemove && managementError && (
        <p role="alert">{t('matches.management.errors.unavailable')}</p>
      )}
      {!cancelled && (canRemove || (roster !== null && roster.length > 0)) && (
        <div id="match-players" {...stylex.props(shell.anchor)}>
          <MatchRosterCard
            eventId={eventId}
            roster={roster ?? []}
            waiting={eventWaitingFor(event)}
            participants={
              canRemove
                ? managementParticipants.filter(
                    () =>
                      registration !== null &&
                      registration.state !== 'none' &&
                      (registration.state !== 'accepted' || registration.attempt_id !== undefined)
                  )
                : undefined
            }
            callerOrder={
              registration && 'accepted_order' in registration ? registration.accepted_order : null
            }
            disabled={event.is_past || Date.parse(event.registration_cutoff_at) <= asOf}
            started={event.is_past}
          />
        </div>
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
  // The closed layout already says registration is closed to a caller without a place.
  const saysClosed =
    registration !== null &&
    (['none', 'rejected', 'expired', 'withdrawn', 'removed_by_creator'].includes(
      registration.state
    ) ||
      (registration.state === 'accepted' && registration.participation === 'reserve_not_playing'));
  const banner =
    unavailable &&
    (!registration ||
      cancelled ||
      (unavailable === 'closed' && !saysClosed) ||
      (management && (unavailable === 'started' || unavailable === 'result_protected')))
      ? unavailable
      : null;
  return (
    <main
      data-route-chrome="navigation"
      data-result-entry={resultEntry ? 'available' : undefined}
      {...stylex.props(stylex.defaultMarker(), shell.page)}
    >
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
      <div {...stylex.props(shell.groups, resultEntry && shell.resultEntryPage)}>
        {resultEntry && management?.correction.available && (
          <ButtonLink
            size="sm"
            to="/matches/$eventId/record"
            params={{ eventId: management.correction.event_id }}
            search={{ correctionProposalId: undefined, groupNumber: undefined }}
          >
            {t('matches.results.title')}
          </ButtonLink>
        )}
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
          canAct={canAct}
          showClaim={canAct || (forCommunity && communityJoin.state.kind === 'join')}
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
          role={
            placed && organizerAway ? (
              <MatchOrganizerRole
                note={
                  action === 'closed'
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
              paired={
                hero !== null &&
                hero.players.some((player) => player.accepted_order === callerOrder) &&
                hero.players.every((player) => player.planned_team !== undefined)
              }
            />
          )}
          {/* D3: the public-guest frames are reused for signed-in states only; this route stays under _protected. */}
          {invitation && !cancelled && (
            <MatchInvitationPanel
              key={event.event_id}
              eventId={event.event_id}
              invitation={invitation}
              timezone={event.timezone}
              pendingApproval={registration?.state === 'pending'}
              actionSlot={actionBarSlot}
            />
          )}
          {!cancelled && !unavailable && (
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
            <section
              role="alert"
              aria-labelledby="match-registration-error-heading"
              {...stylex.props(shell.card)}
            >
              <h2 id="match-registration-error-heading" {...stylex.props(shell.title)}>
                {t('matchRegistration.loadError.title')}
              </h2>
              <p {...stylex.props(shell.copy)}>{t('matchRegistration.loadError.body')}</p>
              <Button onClick={onRetry}>{t('matchRegistration.loadError.retry')}</Button>
            </section>
            {lowerPanels}
          </>
        ) : registration && !cancelled ? (
          <MatchRegistrationPanel
            event={event}
            registration={registration}
            unavailable={unavailable}
            onShare={inBar ? () => void share() : undefined}
            shareStatus={shareFeedback}
            invitationPending={invitationPending}
            placement={{
              forecast,
              completes: forecast?.kind === 'group' && event.reserve_count === 3,
              fittingLevel:
                event.restriction_enabled &&
                event.min_level !== null &&
                event.max_level !== null &&
                event.caller_eligibility === 'member'
                  ? callerLevel
                  : null
            }}
            community={communityJoin}
            onRetry={onRetry}
          >
            {lowerPanels}
          </MatchRegistrationPanel>
        ) : (
          lowerPanels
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
