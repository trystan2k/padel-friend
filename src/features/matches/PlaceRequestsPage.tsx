import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Notice } from '../../components/ui/Notice/Notice';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { ProvisionalBadge } from '../../components/ui/ProvisionalBadge/ProvisionalBadge';
import { RequestCard } from '../../components/ui/RequestCard/RequestCard';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { capitalizeFirst } from '../../lib/capitalize-first';
import { useNewSeed } from '../../lib/page-reread';
import { dateTimeLabel, startTime } from '../home/home-format';
import { formatDisplayLevel } from '../player/rating-config';
import { DeclineRequestSheet } from './DeclineRequestSheet';
import { competitionPill, groupPlaces } from './match-court';
import type { MatchEventDetail } from './match-contracts';
import { closingDay, matchDate, otherZoneName, sentAgo } from './match-detail-format';
import { heroGroup, rosterGroups, signUpClosed, groupAverage } from './match-detail-model';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import { shortNames } from './match-pairs';
import { placeAnswerErrorKey } from './match-registration-error-copy';
import type {
  AnsweredMatchRegistrationRequest,
  MatchRegistrationErrorCode,
  MatchRegistrationQueue,
  MatchRegistrationRequest,
  MatchRosterEntry,
  MyMatchRegistration
} from './match-registration-model';
import type { MatchRegistrationDecision } from './match-registration.validators';
import { MatchHero } from './MatchHero';
import { matchOverviewStyles as s } from './match-overview.styles';
import {
  fitCopy,
  flagCopy,
  outcomeCopy,
  summaryTextCopy,
  summaryTitleCopy
} from './place-request-copy';
import {
  answerEffect,
  answerOutcome,
  approveAction,
  averageWith,
  claimRequest,
  fitLine,
  requestFlags,
  requestsSummary,
  type LastAnswer
} from './place-request-rules';
import { useMatchRequestQueue } from './use-match-registration';
import { usePlayerZone } from './use-player-zone';

const LIST_STYLE = stylex.create({
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-12)',
    margin: 0,
    padding: 0,
    listStyle: 'none'
  }
});

/** Refusals after which declining this request can no longer work. */
const GONE: ReadonlySet<MatchRegistrationErrorCode> = new Set([
  'already_resolved',
  'closed',
  'not_found'
]);

type Entry =
  | { open: true; request: MatchRegistrationRequest }
  | { open: false; request: AnsweredMatchRegistrationRequest };

/** Oldest first, open and answered together, so a card keeps its place once answered. */
function entries(queue: MatchRegistrationQueue): Entry[] {
  return [
    ...queue.requests.map((request) => ({ open: true as const, request })),
    ...queue.answered.map((request) => ({ open: false as const, request }))
  ].sort(
    (a, b) =>
      Date.parse(a.request.requested_at) - Date.parse(b.request.requested_at) ||
      a.request.attempt_id.localeCompare(b.request.attempt_id)
  );
}

type PlaceRequestsPageProps = {
  event: MatchEventDetail;
  queue: MatchRegistrationQueue;
  /** Null when it could not be read. */
  roster: MatchRosterEntry[] | null;
  registration?: MyMatchRegistration | null;
};

/** The organizer's place requests (frames CLn9x, e5UXQ, wB4gm, qbPkf and Z6Kzho). */
export function PlaceRequestsPage({
  event,
  queue: latest,
  roster,
  registration = null
}: PlaceRequestsPageProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const playerZone = usePlayerZone();
  const listId = useId();
  const controller = useMatchRequestQueue({
    eventId: event.event_id,
    cutoffAt: latest.registration_cutoff_at
  });

  const [sheet, setSheet] = useState<{ open: boolean; request: MatchRegistrationRequest | null }>({
    open: false,
    request: null
  });
  // No card is replaced under an open sheet or a running answer: the newer read waits.
  const [queue, setQueue] = useState(latest);
  if (queue !== latest && !sheet.open && !controller.pending) setQueue(latest);

  const [last, setLast] = useState<{
    attemptId: string;
    decision: MatchRegistrationDecision;
  } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const cards = useRef(new Map<string, HTMLHeadingElement>());
  const returnFocus = useRef<HTMLElement | null>(null);
  const fallbackFocus = useRef<HTMLElement | null>(null);

  // A request that was not there before is said once; focus and scroll stay where they are.
  const [seen, setSeen] = useState(
    () => new Set([...latest.requests, ...latest.answered].map((entry) => entry.attempt_id))
  );
  const [arrival, setArrival] = useState('');
  useNewSeed(queue, (next) => {
    const added = next.requests.filter((request) => !seen.has(request.attempt_id));
    if (added.length === 0) return;
    setSeen(new Set([...seen, ...added.map((request) => request.attempt_id)]));
    setArrival(
      added
        .map((request) =>
          t('matchRegistration.requests.announceNew', { name: fullName(request.display_name) })
        )
        .join(' ')
    );
  });

  function fullName(name: string | null) {
    return name ?? t('matchRegistration.roster.playerFallback');
  }

  const list = entries(queue);
  const short = shortNames(
    list.map((entry) => entry.request),
    t('matchRegistration.roster.playerFallback')
  );
  /** The name in sentences; buttons and open cards take the full one. */
  const firstNames = new Map(list.map((entry, i) => [entry.request.attempt_id, short[i]!]));

  const closed = signUpClosed(event);
  const effect = answerEffect(queue);
  const level = (value: number) => formatDisplayLevel(value, locale);
  const bound = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2
  });

  const answered = last && queue.answered.find((entry) => entry.attempt_id === last.attemptId);
  const answeredName = answered ? firstNames.get(answered.attempt_id)! : '';
  const outcome = answered ? answerOutcome(answered, queue) : null;
  const answeredCopy = outcome && outcomeCopy(t, outcome, answeredName);
  const summaryLast: LastAnswer | null =
    last?.decision !== 'approve' || !outcome
      ? null
      : outcome.kind === 'reserve' && outcome.position !== null
        ? { kind: 'approved_reserve', name: answeredName, position: outcome.position }
        : { kind: 'approved', name: answeredName };
  const summary = requestsSummary({
    counts: queue,
    open: queue.requests,
    answered: queue.answered,
    closed,
    last: summaryLast
  });

  const feedback = controller.feedback;
  const failure =
    feedback?.kind === 'error'
      ? t(placeAnswerErrorKey(feedback.code))
      : feedback?.kind === 'offline'
        ? t('matchRegistration.requests.offline')
        : null;
  const declineFailed = sheet.open && failure !== null;
  const approveFailure = !sheet.open && last === null ? failure : null;

  // A refused request can leave its card, and focus with it.
  useEffect(() => {
    if (approveFailure && document.activeElement === document.body) heading.current?.focus();
  }, [approveFailure, queue]);

  /** The next open card's heading, else the first one still open, else the page heading. */
  function nextFocus(attemptId: string): HTMLElement | null {
    const from = list.findIndex((entry) => entry.request.attempt_id === attemptId);
    const next = [...list.slice(from + 1), ...list.slice(0, from)].find((entry) => entry.open);
    return (next && cards.current.get(next.request.attempt_id)) ?? heading.current;
  }

  async function approve(request: MatchRegistrationRequest) {
    setLast(null);
    controller.clearFeedback();
    const target = nextFocus(request.attempt_id);
    const result = await controller.decide(request.attempt_id, 'approve');
    if (result?.status !== 'approved') return;
    setLast({ attemptId: request.attempt_id, decision: 'approve' });
    target?.focus();
  }

  async function decline() {
    const request = sheet.request;
    if (!request) return;
    setLast(null);
    const result = await controller.decide(request.attempt_id, 'reject');
    if (result?.status !== 'rejected') return;
    setLast({ attemptId: request.attempt_id, decision: 'reject' });
    returnFocus.current = null;
    fallbackFocus.current = nextFocus(request.attempt_id);
    setSheet({ open: false, request });
  }

  function askDecline(request: MatchRegistrationRequest, button: HTMLElement) {
    controller.clearFeedback();
    returnFocus.current = button;
    fallbackFocus.current = heading.current;
    setSheet({ open: true, request });
  }

  const organizerOrder = registration?.state === 'accepted' ? registration.accepted_order : null;
  const groups =
    roster === null
      ? null
      : rosterGroups({
          roster,
          accepted: queue.accepted_count,
          maximum: queue.maximum_registrations,
          closed,
          callerOrder: organizerOrder
        });
  const claimant = closed ? null : claimRequest(queue.requests, effect);
  // The group still filling; an empty one with nobody to claim it shows the last complete group.
  const hero =
    groups &&
    (groups.filling && (groups.filling.players.length > 0 || claimant)
      ? groups.filling
      : (groups.complete.at(-1) ?? heroGroup(groups, organizerOrder)));

  function court() {
    if (!hero) return undefined;
    const claimName =
      claimant && 'group' in effect && effect.group === hero.number
        ? firstNames.get(claimant.attempt_id)!
        : null;
    const [first, second, third, fourth] = groupPlaces({
      t,
      locale,
      players: hero.players,
      callerOrder: organizerOrder,
      claim: claimName
        ? {
            label: t('matchRegistration.requests.hero.claim', { name: claimName }),
            spokenName: t('matchRegistration.requests.hero.claimSpoken', { name: claimName })
          }
        : null
    });
    return {
      title: t('matches.card.group', { number: hero.number }),
      places:
        hero.complete || hero.placesLeft === 0
          ? t('matches.seats.full')
          : t('matches.seats.placesLeft', { count: hero.placesLeft }),
      court: {
        list: t('matches.detail.groupPlayers', { number: hero.number }),
        sides: [{ places: [first, second] }, { places: [third, fourth] }] as const
      }
    };
  }

  const zone = event.timezone;
  const cutoff = queue.registration_cutoff_at;
  function closingLine() {
    const time = startTime(cutoff, locale, zone);
    const day = closingDay(event.as_of, cutoff, locale, zone);
    const line = closed
      ? t('matchRegistration.requests.hero.closed', {
          date: matchDate(cutoff, locale, zone),
          time
        })
      : t(`matchRegistration.requests.hero.closes_${day.day}`, {
          time,
          ...(day.day === 'date' && { date: day.date })
        });
    return [line, otherZoneName(event.starts_at, locale, zone, playerZone)]
      .filter(Boolean)
      .join(' · ');
  }

  const pill = competitionPill(t, event);
  const average = hero?.complete && event.event_type !== 'friendly' ? groupAverage(hero) : null;

  function note(request: MatchRegistrationRequest) {
    const when = sentAgo(
      locale,
      request.requested_at,
      event.as_of,
      t('matchRegistration.requests.card.justNow')
    );
    const key = request.registration_source === 'guest' ? 'guest' : 'member';
    return t(`matchRegistration.requests.card.${key}`, { when });
  }

  const busy = controller.pending || !controller.online || closed;

  function card(entry: Entry) {
    const { request } = entry;
    const id = request.attempt_id;
    const name = fullName(request.display_name);
    const first = firstNames.get(id)!;
    const common = {
      avatarName: request.display_name,
      headingLevel: 3 as const,
      headingRef: (node: HTMLHeadingElement | null) => {
        if (node) cards.current.set(id, node);
        else cards.current.delete(id);
      }
    };
    const declineAction = (open: MatchRegistrationRequest) => ({
      label: t('matchRegistration.queue.decline'),
      accessibleName: t('matchRegistration.queue.declineLabel', { name }),
      onClick: (click: MouseEvent<HTMLElement>) => askDecline(open, click.currentTarget)
    });
    if (!entry.open) {
      const result = answerOutcome(entry.request, queue);
      const copy = outcomeCopy(t, result, first);
      return (
        <RequestCard
          key={id}
          {...common}
          state={copy.state}
          title={copy.title}
          note={
            result.kind === 'in_group'
              ? t('matchRegistration.requests.card.noteWhen', {
                  note: copy.note,
                  when: sentAgo(
                    locale,
                    entry.request.decided_at,
                    event.as_of,
                    t('matchRegistration.requests.card.justNow')
                  )
                })
              : copy.note
          }
          pill={copy.pill}
        />
      );
    }
    const open = entry.request;
    if (!open.eligible) {
      const copy = outcomeCopy(t, { kind: 'ineligible' }, first);
      return (
        <RequestCard
          key={id}
          {...common}
          state="unavailable"
          title={copy.title}
          note={copy.note}
          pill={copy.pill}
          action={{ ...declineAction(open), disabled: busy }}
        />
      );
    }
    const action = approveAction(effect);
    const withNewcomer =
      event.event_type === 'friendly'
        ? null
        : averageWith(
            groups?.filling?.players.map((player) => player.display_level) ?? [],
            open.display_level
          );
    const flags = requestFlags(open, event);
    return (
      <RequestCard
        key={id}
        {...common}
        state="open"
        title={name}
        note={note(open)}
        level={
          open.display_level === null
            ? { text: t('matchRegistration.requests.card.levelNotSet') }
            : {
                value: level(open.display_level),
                label: t('matchRegistration.requests.card.level')
              }
        }
        flags={flags.map((flag) =>
          flag.code === 'provisional' ? (
            <ProvisionalBadge key={flag.code} />
          ) : (
            <StatusBadge
              key={flag.code}
              tone={flag.code === 'guest' ? 'neutral' : 'warning'}
              icon={flag.code === 'guest' ? 'user-round' : 'triangle-alert'}
            >
              {flagCopy(t, flag, (value) => bound.format(value))}
            </StatusBadge>
          )
        )}
        fit={fitCopy(t, fitLine(effect, withNewcomer), first, level)}
        decline={declineAction(open)}
        {...(action && {
          approve: {
            label:
              action === 'reserve'
                ? t('matchRegistration.requests.card.addToReserve')
                : t('matchRegistration.queue.approve'),
            accessibleName:
              action === 'reserve'
                ? t('matchRegistration.requests.card.addToReserveLabel', { name })
                : t('matchRegistration.queue.approveLabel', { name }),
            onClick: () => void approve(open)
          }
        })}
        {...(controller.decidingAttemptId === id && !sheet.open && { saving: 'approve' as const })}
        disabled={busy}
      />
    );
  }

  const allAnswered = queue.requests.length === 0;

  return (
    <main data-route-chrome="navigation" {...stylex.props(shell.page)}>
      <TopBar
        title={t('matchRegistration.requests.title')}
        titleAs="p"
        back={{
          to: '/matches/$eventId',
          params: { eventId: event.event_id },
          label: t('matches.players.back')
        }}
      />
      <div {...stylex.props(shell.groups)}>
        {summary === null ? (
          <EmptyState
            icon="user-check"
            headingLevel={1}
            headingRef={heading}
            title={t('matchRegistration.requests.empty.title')}
            body={t('matchRegistration.requests.empty.body')}
          />
        ) : (
          <>
            <PageHeading
              headingRef={heading}
              title={summaryTitleCopy(t, summary.title)}
              body={summaryTextCopy(t, summary.text)}
            />
            {approveFailure && (
              <Notice tone="error" role="alert">
                {approveFailure}
              </Notice>
            )}
            <MatchHero
              date={`${capitalizeFirst(matchDate(event.starts_at, locale, zone), locale)}, ${startTime(event.starts_at, locale, zone)}`}
              pill={
                <StatusBadge tone={pill.tone} icon={pill.icon}>
                  {pill.text}
                </StatusBadge>
              }
              venue={event.venue_name}
              details={closingLine()}
              group={court()}
              insight={
                average === null
                  ? undefined
                  : {
                      icon: 'scale',
                      text: t('matches.detail.insight.groupAverage', { average: level(average) })
                    }
              }
            />
            <section aria-labelledby={listId} {...stylex.props(s.section)}>
              <SectionHeader
                id={listId}
                level={2}
                title={t(
                  `matchRegistration.requests.${closed ? 'listClosed' : allAnswered ? 'listAnswers' : 'listOpen'}`
                )}
              />
              <ul aria-labelledby={listId} {...stylex.props(LIST_STYLE.list)}>
                {list.map(card)}
              </ul>
            </section>
          </>
        )}
        <output {...stylex.props(accessibilityStyles.visuallyHidden)}>
          {answeredCopy && `${answeredCopy.title}. ${answeredCopy.note}`}
        </output>
        <output {...stylex.props(accessibilityStyles.visuallyHidden)}>{arrival}</output>
        {summary !== null && allAnswered && !closed && (
          <StickyActions data-match-action-bar="" xstyle={shell.actionBar}>
            <ButtonLink to="/matches/$eventId/players" params={{ eventId: event.event_id }}>
              {t('matchRegistration.requests.seePlayers')}
            </ButtonLink>
          </StickyActions>
        )}
      </div>
      <DeclineRequestSheet
        open={sheet.open}
        onOpenChange={(open) => {
          if (open) return;
          controller.clearFeedback();
          setSheet({ open: false, request: sheet.request });
        }}
        name={sheet.request?.display_name ?? null}
        cutoff={dateTimeLabel(cutoff, locale, zone, playerZone !== null && playerZone !== zone)}
        busy={controller.pending}
        error={declineFailed ? failure : null}
        canDecline={controller.online && !(feedback?.kind === 'error' && GONE.has(feedback.code))}
        onDecline={() => void decline()}
        returnFocus={returnFocus}
        fallbackFocus={fallbackFocus}
      />
    </main>
  );
}
