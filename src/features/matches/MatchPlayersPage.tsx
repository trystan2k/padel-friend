import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { PlayerRow } from '../../components/ui/PlayerRow/PlayerRow';
import { ProvisionalBadge } from '../../components/ui/ProvisionalBadge/ProvisionalBadge';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { capitalizeFirst } from '../../lib/capitalize-first';
import { useRouteRefresh } from '../../lib/use-route-refresh';
import { startTime } from '../home/home-format';
import { formatDisplayLevel } from '../player/rating-config';
import { GroupCard } from './GroupCard';
import type { MatchEventDetail } from './match-contracts';
import { matchDate, otherZoneName } from './match-detail-format';
import { groupAverage, rosterGroups, signUpClosed, type MatchGroup } from './match-detail-model';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import type { ManagementParticipant, MatchEventManagement } from './match-management-model';
import { matchPlayersStyles as s } from './match-players.styles';
import type { MatchRosterEntry, MyMatchRegistration } from './match-registration-model';
import { MatchParticipantActions } from './MatchParticipantActions';
import { MatchRegistrationLoadError, MatchUnavailable } from './MatchReadFailure';
import { MatchStatusBanner } from './MatchStatusBanner';
import { usePlayerZone } from './use-player-zone';

type MatchPlayersPageProps = {
  eventId: string;
  event: MatchEventDetail | null;
  loadError?: boolean;
  onRetry: () => void | Promise<void>;
  registration?: MyMatchRegistration | null;
  registrationError?: boolean;
  /** Null when it could not be read. */
  roster: MatchRosterEntry[] | null;
  managementParticipants?: ManagementParticipant[];
  managementError?: boolean;
  management?: MatchEventManagement | null;
  /** The address fragment, such as `group-2`. */
  hash?: string;
};

const TITLE_ID = 'match-management-heading';

/** One value, so the list only "changes" when the server's does. */
const NO_PARTICIPANTS: ManagementParticipant[] = [];

type Row = Pick<
  MatchRosterEntry,
  'accepted_order' | 'display_name' | 'display_level' | 'is_provisional'
>;

/** Scrolls to the group a link points at and moves focus to its title, once per address. */
function useGroupFocus(hash: string) {
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (handled.current === hash || !/^group-\d+$/.test(hash)) return;
    const group = document.getElementById(hash);
    const heading = group?.querySelector<HTMLElement>('h2');
    // The players can arrive later, after a retry: keep looking until the group is there.
    if (!group || !heading) return;
    handled.current = hash;
    group.scrollIntoView?.({ block: 'start' });
    heading.focus({ preventScroll: true });
  });
}

/**
 * A removed player's row leaves with its dialog, and focus with them: it goes to the page title.
 * Returns what to call with the attempt that is being removed.
 */
function useFocusAfterRemoval(participants: ManagementParticipant[]) {
  const removing = useRef<string | null>(null);
  useEffect(() => {
    const attempt = removing.current;
    if (
      !attempt ||
      participants.some((entry) => entry.attempt_id === attempt && entry.participation !== null)
    )
      return;
    removing.current = null;
    // After the dialog has let go of focus.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body)
        document.getElementById(TITLE_ID)?.focus({ preventScroll: true });
    });
  }, [participants]);
  return (attempt: string) => {
    removing.current = attempt;
  };
}

/** Every player of a match, group by group (frame xC04T). */
export function MatchPlayersPage({
  eventId,
  event,
  loadError = false,
  onRetry,
  registration = null,
  registrationError = false,
  roster,
  managementParticipants = NO_PARTICIPANTS,
  managementError = false,
  management = null,
  hash = ''
}: MatchPlayersPageProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const playerZone = usePlayerZone();
  const [openedAt] = useState(() => Date.now());
  useRouteRefresh({ scope: `registration:${eventId}` });
  useGroupFocus(hash);
  const onRemove = useFocusAfterRemoval(managementParticipants);

  if (!event) return <MatchUnavailable loadError={loadError} onRetry={onRetry} />;

  const cancelled = event.status === 'cancelled';
  const friendly = event.event_type === 'friendly';
  const callerOrder = registration?.state === 'accepted' ? registration.accepted_order : null;
  const groups =
    roster === null || cancelled
      ? null
      : rosterGroups({
          roster,
          participants: managementParticipants,
          accepted: event.accepted_count,
          maximum: event.maximum_registrations ?? null,
          closed: signUpClosed(event),
          callerOrder
        });

  const canRemove = management?.actions.remove.allowed === true && !cancelled;
  // Removal waits for the caller's own place: their row must never offer it.
  const removable =
    canRemove &&
    registration !== null &&
    registration.state !== 'none' &&
    (registration.state !== 'accepted' || registration.attempt_id !== undefined);
  const removalClosed = event.is_past || Date.parse(event.registration_cutoff_at) <= openedAt;
  // Pairs are told to the players of the match and to its organizer only.
  const pairsVisible = registration?.state === 'accepted' || management?.is_organizer === true;

  const level = (value: number) => formatDisplayLevel(value, locale);

  function row(player: Row, extra: { position?: number; note?: ReactNode } = {}) {
    const own = player.accepted_order === callerOrder;
    const fallback = t('matchRegistration.roster.playerFallback');
    const name = own ? t('matchRegistration.roster.you') : (player.display_name ?? fallback);
    const target =
      removable && !own
        ? managementParticipants.find((entry) => entry.accepted_order === player.accepted_order)
        : undefined;
    return (
      <PlayerRow
        key={player.accepted_order}
        name={name}
        avatarName={player.display_name}
        highlighted={own}
        position={extra.position}
        note={extra.note}
        badge={player.is_provisional ? <ProvisionalBadge /> : undefined}
        level={
          player.display_level === null
            ? null
            : {
                text: level(player.display_level),
                spoken: t('home.nextMatch.spokenLevel', { level: level(player.display_level) })
              }
        }
        action={
          target && (
            <MatchParticipantActions
              eventId={event!.event_id}
              attemptId={target.attempt_id}
              targetUserId={target.user_id}
              // Two players can share a name, so the action is named after the visible one.
              name={name}
              disabled={removalClosed}
              onRemove={() => onRemove(target.attempt_id)}
            />
          )
        }
      />
    );
  }

  function groupCard(group: MatchGroup) {
    const average = group.complete && !friendly ? groupAverage(group) : null;
    return (
      <GroupCard
        key={group.number}
        id={`group-${group.number}`}
        level={2}
        focusable
        title={t('matches.card.group', { number: group.number })}
        average={
          group.complete
            ? average === null
              ? undefined
              : t('matches.players.average', { average: level(average) })
            : group.placesLeft > 0
              ? t('matches.detail.pill.needs', { count: group.placesLeft })
              : undefined
        }
      >
        {[
          ...group.players.map((player) =>
            row(player, {
              note:
                pairsVisible && player.planned_team
                  ? t(`matches.results.teams.${player.planned_team}`)
                  : undefined
            })
          ),
          ...Array.from({ length: group.complete ? 0 : group.placesLeft }, (_, index) => (
            <PlayerRow key={`free-${index}`} tone="open" name={t('matches.detail.free')} />
          ))
        ]}
      </GroupCard>
    );
  }

  const shownGroups = groups
    ? [...groups.complete, ...(groups.filling?.players.length ? [groups.filling] : [])]
    : [];
  const awaiting = groups?.awaiting ?? [];
  const empty =
    groups !== null &&
    shownGroups.length + groups.queue.length + groups.notPlaying.length + awaiting.length === 0;

  const zone = event.timezone;
  const zoneNote = otherZoneName(event.starts_at, locale, zone, playerZone);
  const summary = [
    [
      `${capitalizeFirst(matchDate(event.starts_at, locale, zone), locale)}, ${startTime(event.starts_at, locale, zone)}`,
      zoneNote
    ]
      .filter(Boolean)
      .join(' '),
    !cancelled &&
      [
        t('matches.players.playing', { count: event.playing_count }),
        // The players of a filling group are not a reserve queue.
        groups !== null &&
          groups.queue.length > 0 &&
          t('matches.players.reserve', { count: groups.queue.length })
      ]
        .filter(Boolean)
        .join(', ')
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <main data-route-chrome="navigation" {...stylex.props(shell.page)}>
      <TopBar
        title={t('matches.players.title')}
        // A removed player's row takes its button with it: focus comes back to the page title.
        headingId={TITLE_ID}
        back={{
          to: '/matches/$eventId',
          params: { eventId: event.event_id },
          label: t('matches.players.back')
        }}
      />
      <div {...stylex.props(shell.groups)}>
        <p {...stylex.props(s.summary)}>{summary}</p>
        {cancelled && <MatchStatusBanner variant="cancelled" />}
        {registrationError && <MatchRegistrationLoadError onRetry={onRetry} />}
        {canRemove && managementError && (
          <p role="alert">{t('matches.management.errors.unavailable')}</p>
        )}
        {!cancelled && !groups && (
          <LoadError
            title={t('matches.detail.playersUnavailable')}
            headingLevel={2}
            afterAction
            onRetry={onRetry}
          />
        )}
        {empty && (
          <EmptyState
            icon="users"
            title={t('matches.players.emptyTitle')}
            body={t('matches.players.emptyBody')}
          />
        )}
        {shownGroups.map(groupCard)}
        {groups && groups.queue.length > 0 && (
          <PlayerSection
            title={t('matchRegistration.roster.reserveTitle')}
            note={t('matchRegistration.roster.orderNote')}
            ordered
          >
            {groups.queue.map((player, index) =>
              row(player, { position: player.reserve_position ?? index + 1 })
            )}
          </PlayerSection>
        )}
        {groups && groups.notPlaying.length > 0 && (
          <PlayerSection title={t('matchRegistration.roster.notPlayingTitle')}>
            {groups.notPlaying.map((player) =>
              row(player, { note: t('matches.players.notPlayingReason') })
            )}
          </PlayerSection>
        )}
        {awaiting.length > 0 && (
          <PlayerSection
            title={t('matchRegistration.roster.awaitingTitle')}
            note={t('matchRegistration.roster.awaitingNote')}
          >
            {awaiting.map((player) =>
              row(player, { note: t('matchRegistration.roster.awaitingStatus') })
            )}
          </PlayerSection>
        )}
      </div>
    </main>
  );
}

/** A titled list of the players outside the groups, with what the list means. */
function PlayerSection({
  title,
  note,
  ordered = false,
  children
}: {
  title: string;
  note?: string;
  ordered?: boolean;
  /** One `PlayerRow` per child. */
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} {...stylex.props(s.section)}>
      <SectionHeader id={id} level={2} title={title} />
      <ListCard render={ordered ? <ol /> : <ul />} aria-labelledby={id}>
        {children}
      </ListCard>
      {note && <p {...stylex.props(s.note)}>{note}</p>}
    </section>
  );
}
