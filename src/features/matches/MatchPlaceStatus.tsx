import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { controlStyles } from '../../components/ui/control.styles';
import { FactList } from '../../components/ui/FactList/FactList';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { startTime } from '../home/home-format';
import type { MatchEventDetail } from './match-contracts';
import { closingDay, sentAgo, weekdayDeadline } from './match-detail-format';
import {
  canFormGroup,
  movedUp,
  placeSnapshot,
  placeStatus,
  signUpClosed,
  type MovedUp,
  type PlaceSnapshot,
  type PlaceStatus
} from './match-detail-model';
import { matchEventCounts } from './match-model';
import type { MyMatchRegistration } from './match-registration-model';
import { MatchParticipantActions } from './MatchParticipantActions';
import { PlaceCard } from './PlaceCard';

type PlaceCardProps = ComponentProps<typeof PlaceCard>;

/** The card's title takes focus when the button that had it is gone. */
const HEADING_ID = 'match-registration-heading';

/** The statuses a player can only leave by their own press, which the bar already announces. */
const ACTED_ON = new Set<PlaceStatus['kind'] | undefined>([
  undefined,
  'left',
  'removed',
  'declined',
  'expired',
  'organizer_only'
]);

/**
 * The caller's place or request, one status at a time. It keeps what it last saw, so a refresh can
 * say that the player moved up, and announces a change the player did not make.
 */
export function MatchPlaceStatus({
  event,
  registration,
  isOrganizer,
  canRegisterAgain,
  paired,
  toldByInvitation = false
}: {
  event: MatchEventDetail;
  registration: MyMatchRegistration;
  isOrganizer: boolean;
  /** The sticky bar offers the place again, so the card offers no other way. */
  canRegisterAgain: boolean;
  /** The hero already draws the caller's set pairs, so a plain place needs no card. */
  paired: boolean;
  /** The invitation's line already says "You're in". */
  toldByInvitation?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const counts = matchEventCounts(event);

  const snapshot = placeSnapshot(registration, counts.groups);
  const [seen, setSeen] = useState<{ place: PlaceSnapshot | null; moved: MovedUp | null }>({
    place: snapshot,
    moved: null
  });
  if (
    seen.place?.attempt !== snapshot?.attempt ||
    seen.place?.participation !== snapshot?.participation ||
    seen.place?.groupCount !== snapshot?.groupCount
  ) {
    const same = seen.place?.attempt === snapshot?.attempt;
    setSeen({
      place: snapshot,
      moved:
        movedUp(seen.place, snapshot) ??
        (same && snapshot?.participation === 'playing' ? seen.moved : null)
    });
  }

  const found = placeStatus({
    registration,
    playing: counts.playing,
    maximum: event.maximum_registrations ?? null,
    closed: signUpClosed(event),
    isOrganizer,
    moved: seen.moved
  });
  // A request read just before the cutoff can't still be waiting once registration has closed.
  const status: PlaceStatus | null =
    signUpClosed(event) && found?.kind === 'pending' ? { kind: 'expired' } : found;

  const time = (instant: string) => startTime(instant, locale, event.timezone);
  const groupLink = (
    <ButtonLink
      size="sm"
      variant="secondary"
      to="/matches/$eventId/players"
      params={{ eventId: event.event_id }}
      hash={status && 'group' in status ? `group-${status.group}` : undefined}
    >
      {t('matchRegistration.place.seeGroup')}
    </ButtonLink>
  );
  const another = (
    <ButtonLink size="sm" variant="secondary" to="/matches">
      {t('matches.detail.action.findAnother')}
    </ButtonLink>
  );
  const leave = (attemptId: string | undefined, label?: string) =>
    attemptId && !signUpClosed(event) ? (
      <MatchParticipantActions
        key={`${event.event_id}:${attemptId}`}
        eventId={event.event_id}
        attemptId={attemptId}
        label={label}
      />
    ) : undefined;
  const attemptId = registration.state === 'accepted' ? registration.attempt_id : undefined;
  const seats = {
    seats: { taken: 4, you: true, label: t('matches.detail.seatsTaken', { count: 4 }) }
  } as const;

  const card = (():
    | (Omit<PlaceCardProps, 'level' | 'headingId' | 'body'> & { body?: string })
    | null => {
    // After the start the hero draws a held place; only what became of the others still matters.
    if (
      event.is_past &&
      (status?.kind === 'playing' ||
        status?.kind === 'moved_up' ||
        status?.kind === 'filling' ||
        status?.kind === 'reserve')
    )
      return null;
    switch (status?.kind) {
      case 'playing':
        if (status.approvedAt)
          return {
            title: t('matchRegistration.place.approvedTitle', { group: status.group }),
            body: t('matchRegistration.place.approvedBody', { time: time(status.approvedAt) }),
            mark: seats,
            action: groupLink
          };
        return paired || toldByInvitation
          ? null
          : {
              title: t('matchRegistration.place.inGroupTitle', { group: status.group }),
              body: t('matchRegistration.place.inGroupBody'),
              mark: seats,
              action: groupLink
            };
      case 'moved_up':
        return {
          title: t('matchRegistration.place.movedUpTitle'),
          body: t(
            `matchRegistration.place.${status.reason === 'group_filled' ? 'movedUpFilled' : 'movedUpLeft'}`,
            { group: status.group }
          ),
          mark: { tone: 'green', icon: 'arrow-up' },
          action: groupLink
        };
      // After a direct join the hero says it all.
      case 'filling':
        return status.approvedAt
          ? {
              title: t('matchRegistration.place.fillingTitle'),
              body: t('matchRegistration.place.fillingBody', { time: time(status.approvedAt) }),
              mark: { tone: 'neutral', icon: 'hourglass' },
              action: leave(attemptId)
            }
          : null;
      case 'reserve':
        return {
          title: status.approvedAt
            ? t('matchRegistration.place.approvedReserveTitle', { position: status.position })
            : t('matchRegistration.place.reserveTitle', { position: status.position }),
          body: !canFormGroup(event.maximum_registrations ?? null)
            ? t('matches.detail.action.noGroup')
            : status.approvedAt
              ? t('matchRegistration.place.approvedReserveBody', { time: time(status.approvedAt) })
              : t('matchRegistration.place.reserveBody'),
          mark: { tone: 'neutral', text: String(status.position) },
          action: leave(attemptId, t('matchRegistration.place.leaveReserve'))
        };
      case 'not_playing':
        return {
          title: t('matchRegistration.place.notPlayingTitle'),
          body: t('matchRegistration.place.notPlayingBody'),
          mark: { tone: 'neutral', icon: 'hourglass' },
          action: another
        };
      case 'reconfirm': {
        const deadline = new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: event.timezone
        }).format(new Date(status.deadline));
        return {
          title: t('matches.reconfirmation.requiredBadge'),
          body: t('matches.reconfirmation.deadline', { deadline }),
          mark: { tone: 'amber', icon: 'hourglass' },
          action: leave(status.attemptId)
        };
      }
      case 'reconfirm_missed':
        return {
          title: t('matchRegistration.place.missedTitle'),
          body: t('matches.reconfirmation.excluded'),
          mark: { tone: 'neutral', icon: 'hourglass' },
          action: another
        };
      case 'left':
        return {
          title: t('matchRegistration.place.leftTitle'),
          mark: { tone: 'neutral', icon: 'user-minus' },
          action: canRegisterAgain ? undefined : another
        };
      case 'removed':
        return {
          title: t('matchRegistration.place.removedTitle'),
          body: status.reason
            ? t('matches.management.removalReason', { reason: status.reason })
            : undefined,
          mark: { tone: 'red', icon: 'user-x' },
          action: canRegisterAgain ? undefined : another
        };
      // A waiting request has no card: the page itself says it (`MatchWaitingFacts`).
      case 'declined':
        return {
          title: t('matchRegistration.place.declinedTitle'),
          body: t('matchRegistration.place.declinedBody'),
          mark: { tone: 'red', icon: 'x' },
          action: another
        };
      case 'expired':
        return {
          title: t('matchRegistration.place.expiredTitle'),
          // Registration can be open again, and then nothing is closed.
          body: t(`matchRegistration.place.${canRegisterAgain ? 'openCopy' : 'expiredBody'}`),
          mark: { tone: 'neutral', icon: 'clock-alert' },
          action: another
        };
      default:
        return null;
    }
  })();

  const statusKey = status
    ? `${status.kind}:${'group' in status ? status.group : ''}:${'position' in status ? status.position : ''}`
    : '';
  const [spoken, setSpoken] = useState({ key: statusKey, kind: status?.kind, text: '' });
  if (spoken.key !== statusKey) {
    const title =
      status?.kind === 'organizer_only'
        ? t('matchRegistration.place.organizerOnly')
        : card && [card.title, card.body].filter(Boolean).join('. ').replaceAll('..', '.');
    setSpoken({
      key: statusKey,
      kind: status?.kind,
      text: ACTED_ON.has(spoken.kind) ? '' : (title ?? '')
    });
  }

  // Leaving and asking take the button that was pressed with them: what says so takes focus.
  const hadPlace = useRef(registration.state);
  useEffect(() => {
    const before = hadPlace.current;
    hadPlace.current = registration.state;
    const left =
      registration.state === 'withdrawn' &&
      (before === 'accepted' || before === 'reconfirmation_required');
    const asked = registration.state === 'pending' && before !== 'pending';
    if ((left || asked) && document.activeElement === document.body)
      document.getElementById(HEADING_ID)?.focus();
  }, [registration.state]);

  return (
    <>
      <output aria-live="polite" {...stylex.props(accessibilityStyles.visuallyHidden)}>
        {spoken.text}
      </output>
      {card && <PlaceCard {...card} headingId={HEADING_ID} level={2} />}
    </>
  );
}

/** Who has the request and by when they answer (frame dq6Hz). */
export function MatchWaitingFacts({
  event,
  organizer,
  requestedAt,
  title
}: {
  event: MatchEventDetail;
  /** Instead of "Request sent". */
  title?: string;
  /** The organizer's first name, when known. */
  organizer: string | undefined;
  requestedAt: string | null;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const cutoff = event.registration_cutoff_at;
  return (
    <FactList
      facts={[
        {
          key: 'sent',
          tone: 'green',
          icon: 'send',
          title: (
            <span id={HEADING_ID} tabIndex={-1} {...stylex.props(controlStyles.focusRing)}>
              {title ??
                (organizer
                  ? t('matchRegistration.waiting.sent', { name: organizer })
                  : t('matchRegistration.waiting.sentUnnamed'))}
            </span>
          ),
          meta: requestedAt
            ? t('matchRegistration.waiting.sentWhen', {
                when: sentAgo(locale, requestedAt, event.as_of)
              })
            : undefined
        },
        {
          key: 'answer',
          icon: 'bell',
          title: t('matchRegistration.waiting.hear'),
          meta: t('matchRegistration.waiting.hearBy', {
            deadline: weekdayDeadline(event.as_of, cutoff, locale, event.timezone)
          })
        }
      ]}
    />
  );
}

/** The organizer who left the players: the match is still theirs to run. */
export function MatchOrganizerRole({ note }: { note?: string }) {
  const { t } = useTranslation();
  return (
    <ListCard>
      <ListRow
        isStatic
        tone="green"
        icon="shield"
        title={
          <span id={HEADING_ID} tabIndex={-1} {...stylex.props(controlStyles.focusRing)}>
            {t('matchRegistration.place.organizerOnly')}
          </span>
        }
        meta={note}
      />
    </ListCard>
  );
}

/** "Change of plans?": how to leave a place, or why it can't be left any more. */
export function MatchChangeOfPlans({
  event,
  registration,
  body
}: {
  event: MatchEventDetail;
  registration: MyMatchRegistration;
  /** Instead of the sentence about the closing day, while leaving is possible. */
  body?: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  if (event.is_past || registration.state !== 'accepted' || !registration.attempt_id) return null;
  const counts = matchEventCounts(event);
  const status = placeStatus({
    registration,
    playing: counts.playing,
    maximum: event.maximum_registrations ?? null,
    closed: signUpClosed(event),
    isOrganizer: false,
    moved: null
  });
  // The approved and reserve cards have their own leave button.
  if (status?.kind !== 'playing' && !(status?.kind === 'filling' && !status.approvedAt))
    return null;
  const closed = signUpClosed(event);
  const closing = closingDay(event.as_of, event.registration_cutoff_at, locale, event.timezone);
  return (
    <PlaceCard
      level={2}
      title={t('matchRegistration.place.plansTitle')}
      body={
        closed
          ? t('matchRegistration.place.plansClosed')
          : (body ??
            t(`matchRegistration.place.plans_${closing.day}`, {
              time: closing.time,
              date: closing.day === 'date' ? closing.date : undefined
            }))
      }
      action={
        closed ? undefined : (
          <MatchParticipantActions
            key={`${event.event_id}:${registration.attempt_id}`}
            eventId={event.event_id}
            attemptId={registration.attempt_id}
          />
        )
      }
    />
  );
}
