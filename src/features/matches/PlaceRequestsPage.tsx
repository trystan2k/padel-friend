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
import { MatchUnavailable } from './MatchReadFailure';
import type { ManagementErrorCode } from './match-management-model';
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
import { PlaceRequestsShell, PlaceRequestsUnavailable } from './PlaceRequestsStates';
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

/** Refusals that end answering on this match: its unavailable screen takes over. */
function endingReason(code: MatchRegistrationErrorCode | null): ManagementErrorCode | null {
  return code === 'started' || code === 'cancelled' || code === 'result_protected' ? code : null;
}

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
  /** Why the match takes no more answers. */
  unavailable?: ManagementErrorCode | null;
  /** The page replaced its failed first load: say so and move focus to it. */
  retried?: boolean;
};

/**
 * The organizer's place requests (frames CLn9x, e5UXQ, wB4gm, qbPkf and Z6Kzho; states lscRN,
 * bpomw, XtMcX, a3fWM, f8w2vu and GASRL).
 */
export function PlaceRequestsPage({
  event,
  queue: latest,
  roster,
  registration = null,
  unavailable = null,
  retried = false
}: PlaceRequestsPageProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const playerZone = usePlayerZone();
  const listId = useId();
  const controller = useMatchRequestQueue({
    eventId: event.event_id,
    cutoffAt: latest.registration_cutoff_at,
    asOf: event.as_of
  });

  const [sheet, setSheet] = useState<{ open: boolean; request: MatchRegistrationRequest | null }>({
    open: false,
    request: null
  });
  // No card is replaced under an open sheet or a running answer: the newer read waits.
  const [queue, setQueue] = useState(latest);
  if (queue !== latest && !sheet.open && !controller.pending) setQueue(latest);

  // The last answer sent; `changed` when the request stopped qualifying before it arrived.
  const [last, setLast] = useState<{
    attemptId: string;
    decision: MatchRegistrationDecision | 'changed';
  } | null>(null);
  const [tried, setTried] = useState<string | null>(null);
  /** Why the decline sheet went by itself: only some know the request was not declined. */
  const [sheetClosed, setSheetClosed] = useState<'sheetClosed' | 'closed' | null>(null);
  const [declinesSent, setDeclinesSent] = useState<ReadonlySet<string>>(new Set());
  const [loadedNotice, setLoadedNotice] = useState('');
  const [arrivedClosed] = useState(() => signUpClosed(event));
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

  const changedId = last?.decision === 'changed' ? last.attemptId : null;
  const openRequests = queue.requests.map((request) =>
    request.attempt_id === changedId ? { ...request, eligible: false } : request
  );
  const list = entries({ ...queue, requests: openRequests });
  const short = shortNames(
    list.map((entry) => entry.request),
    t('matchRegistration.roster.playerFallback')
  );
  /** The name in sentences; buttons and open cards take the full one. */
  const firstNames = new Map(list.map((entry, i) => [entry.request.attempt_id, short[i]!]));

  const feedback = controller.feedback;
  const code = feedback?.kind === 'error' ? feedback.code : null;
  const closed = signUpClosed(event) || controller.cutoffReached || code === 'closed';
  // Nothing is left to confirm once registration has closed: the sheet goes and says why.
  if (closed && sheet.open && !controller.pending) {
    setSheet({ open: false, request: sheet.request });
    // A decline that was sent, with no "closed" from the server, may have been stored.
    const sent = sheet.request !== null && declinesSent.has(sheet.request.attempt_id);
    setSheetClosed(sent && code !== 'closed' ? 'closed' : 'sheetClosed');
  }
  const effect = answerEffect(queue);
  const level = (value: number) => formatDisplayLevel(value, locale);
  const bound = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2
  });

  const answered = last && queue.answered.find((entry) => entry.attempt_id === last.attemptId);
  const answeredName = answered ? firstNames.get(answered.attempt_id)! : '';
  const outcome = answered ? answerOutcome(answered, queue) : null;
  const changedName = changedId && firstNames.get(changedId);
  const answeredCopy = outcome && outcomeCopy(t, outcome, answeredName);
  const changed = changedId
    ? {
        kind: 'changed' as const,
        name: changedName || t('matchRegistration.roster.playerFallback')
      }
    : null;
  const summaryLast: LastAnswer | null =
    last?.decision !== 'approve' || !outcome
      ? changed
      : outcome.kind === 'reserve' && outcome.position !== null
        ? { kind: 'approved_reserve', name: answeredName, position: outcome.position }
        : // Only a place in a group is "in": anything else keeps the usual text.
          outcome.kind === 'in_group'
          ? { kind: 'approved', name: answeredName }
          : changed;
  const summary = requestsSummary({
    counts: queue,
    open: openRequests,
    answered: queue.answered,
    closed,
    last: summaryLast
  });

  const errorText = (failed?: MatchRegistrationErrorCode) => t(placeAnswerErrorKey(failed));
  const sheetError = !sheet.open
    ? null
    : code
      ? errorText(code)
      : feedback?.kind === 'offline'
        ? t('matchRegistration.requests.offline')
        : null;

  // A failed approval is said where it can be acted on: on its card while the request is still open,
  // above the list once the card no longer can. States that already say it add nothing.
  const triedOpen = openRequests.find((request) => request.attempt_id === tried);
  const triedListed = list.some((entry) => entry.request.attempt_id === tried);
  let cardError: string | null = null;
  let pageError: string | null = null;
  // Said once the read that follows the answer is done, with the buttons free again.
  if (code && !controller.pending && !sheet.open && !closed && code !== 'requester_ineligible') {
    if (code === 'already_resolved' || code === 'not_found') pageError = errorText(code);
    else if (code === 'full') {
      if (effect.kind !== 'full') cardError = errorText(code);
    } else if (triedOpen) cardError = errorText(code);
    else if (!triedListed) pageError = errorText('not_found');
  }

  // A refused request can leave its card or its buttons, and focus with them.
  useEffect(() => {
    const moved = code !== null || (closed && !arrivedClosed);
    if (moved && document.activeElement === document.body) heading.current?.focus();
  }, [code, closed, arrivedClosed, queue]);

  // A changed card mounts a new heading, so it takes focus once drawn; after the effect above.
  useEffect(() => {
    if (last?.decision === 'changed') cards.current.get(last.attemptId)?.focus();
  }, [last]);

  // Said a turn after the page appears: a live region is only spoken when it changes.
  useEffect(() => {
    if (!retried) return undefined;
    heading.current?.focus();
    const turn = setTimeout(() => setLoadedNotice(t('matchRegistration.requests.loaded')));
    return () => clearTimeout(turn);
  }, [retried, t]);

  /** The next open card's heading, else the first one still open, else the page heading. */
  function nextFocus(attemptId: string): HTMLElement | null {
    const from = list.findIndex((entry) => entry.request.attempt_id === attemptId);
    const next = [...list.slice(from + 1), ...list.slice(0, from)].find((entry) => entry.open);
    return (next && cards.current.get(next.request.attempt_id)) ?? heading.current;
  }

  async function approve(request: MatchRegistrationRequest) {
    setLast(null);
    setSheetClosed(null);
    setTried(request.attempt_id);
    controller.clearFeedback();
    const target = nextFocus(request.attempt_id);
    const result = await controller.decide(request.attempt_id, 'approve');
    if (result?.status === 'error' && result.code === 'requester_ineligible') {
      setLast({ attemptId: request.attempt_id, decision: 'changed' });
    }
    if (result?.status !== 'approved') return;
    setLast({ attemptId: request.attempt_id, decision: 'approve' });
    target?.focus();
  }

  async function decline() {
    const request = sheet.request;
    if (!request) return;
    setLast(null);
    setTried(request.attempt_id);
    // Offline nothing leaves the device.
    if (controller.online) setDeclinesSent((sent) => new Set(sent).add(request.attempt_id));
    const result = await controller.decide(request.attempt_id, 'reject');
    if (result?.status !== 'rejected') return;
    setLast({ attemptId: request.attempt_id, decision: 'reject' });
    returnFocus.current = null;
    fallbackFocus.current = nextFocus(request.attempt_id);
    setSheet({ open: false, request });
  }

  function askDecline(request: MatchRegistrationRequest, button: HTMLElement) {
    setSheetClosed(null);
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
  const claimant = closed ? null : claimRequest(openRequests, effect);
  // The group still filling; an empty one with nobody to claim it shows the last complete group.
  const hero =
    groups &&
    (groups.filling && (groups.filling.players.length > 0 || claimant)
      ? groups.filling
      : (groups.complete.at(-1) ?? heroGroup(groups, organizerOrder)));

  function closeSheet() {
    // A refusal stays on the page once the sheet is gone, and so does an answer to a request that
    // has since left the list: neither may vanish without a word.
    const stillOpen = latest.requests.some(
      (request) => request.attempt_id === sheet.request?.attempt_id
    );
    if (stillOpen && !(code && GONE.has(code))) controller.clearFeedback();
    setSheet({ open: false, request: sheet.request });
  }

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

  const pill = closed
    ? { tone: 'neutral' as const, icon: 'lock' as const, text: t('matches.detail.pill.closed') }
    : competitionPill(t, event);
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

  const busy = controller.pending || !controller.online || controller.unconfirmed;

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
      const decided = entry.request.decided_at;
      const when = closed
        ? t('matchRegistration.requests.card.at', { time: startTime(decided, locale, zone) })
        : sentAgo(locale, decided, event.as_of, t('matchRegistration.requests.card.justNow'));
      return (
        <RequestCard
          key={id}
          {...common}
          state={copy.state}
          title={copy.title}
          note={
            result.kind === 'in_group'
              ? t('matchRegistration.requests.card.noteWhen', { note: copy.note, when })
              : copy.note
          }
          pill={copy.pill}
        />
      );
    }
    const open = entry.request;
    // The server may not have expired it yet, so nobody is said to have been told.
    if (closed) {
      const copy = outcomeCopy(t, { kind: 'ended' }, first);
      return (
        <RequestCard
          key={id}
          {...common}
          state={copy.state}
          title={copy.title}
          note={copy.note}
          pill={copy.pill}
        />
      );
    }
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
              icon={
                flag.code === 'guest'
                  ? 'user-round'
                  : flag.code === 'no_level'
                    ? 'circle-question-mark'
                    : 'triangle-alert'
              }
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
        {...(cardError && tried === id && { error: cardError })}
      />
    );
  }

  const allAnswered = queue.requests.length === 0;

  const ending = event.status === 'cancelled' ? 'cancelled' : (unavailable ?? endingReason(code));
  if (ending) return <PlaceRequestsUnavailable eventId={event.event_id} reason={ending} />;
  // The match moved to somebody else: nothing about its requests is theirs to see.
  if (code === 'forbidden') return <MatchUnavailable loadError={false} onRetry={() => {}} />;

  const limit = queue.maximum_registrations;
  const notices = (
    <>
      {!controller.online && (
        <Notice tone="warning" render={<output />}>
          {t('matchRegistration.requests.offline')}
        </Notice>
      )}
      {effect.kind === 'full' && !closed && !allAnswered && (
        <Notice tone="neutral">
          {t('matchRegistration.requests.limit', { count: limit ?? effect.limit })}
        </Notice>
      )}
      {sheetClosed && (
        <Notice tone="neutral" role="alert">
          {sheetClosed === 'closed'
            ? t('matches.detail.registrationClosed')
            : t('matchRegistration.requests.sheetClosed')}
        </Notice>
      )}
      {pageError && (
        <Notice tone="error" role="alert">
          {pageError}
        </Notice>
      )}
    </>
  );

  const hasFooter = summary !== null && (closed || allAnswered);
  const matchHero = (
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
  );

  return (
    <PlaceRequestsShell eventId={event.event_id}>
      {summary === null ? (
        <>
          <EmptyState
            icon="user-check"
            headingLevel={1}
            headingRef={heading}
            title={t('matchRegistration.requests.empty.title')}
            body={t('matchRegistration.requests.empty.body')}
          />
          {notices}
          {matchHero}
        </>
      ) : (
        <>
          <PageHeading
            headingRef={heading}
            title={summaryTitleCopy(t, summary.title)}
            body={summaryTextCopy(t, summary.text)}
          />
          {notices}
          {matchHero}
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
        {changed && t('matchRegistration.requests.text.changed', { name: changed.name })}
      </output>
      <output {...stylex.props(accessibilityStyles.visuallyHidden)}>{arrival}</output>
      <output {...stylex.props(accessibilityStyles.visuallyHidden)}>{loadedNotice}</output>
      {hasFooter && (
        <StickyActions
          data-match-action-bar=""
          xstyle={shell.actionBar}
          {...(closed && { helper: t('matches.detail.groupsFinal') })}
        >
          <ButtonLink to="/matches/$eventId/players" params={{ eventId: event.event_id }}>
            {t('matchRegistration.requests.seePlayers')}
          </ButtonLink>
        </StickyActions>
      )}
      <DeclineRequestSheet
        open={sheet.open}
        onOpenChange={(open) => {
          if (!open) closeSheet();
        }}
        name={sheet.request?.display_name ?? null}
        cutoff={dateTimeLabel(cutoff, locale, zone, playerZone !== null && playerZone !== zone)}
        busy={controller.pending}
        error={sheetError}
        canDecline={controller.online && !controller.unconfirmed && !(code && GONE.has(code))}
        onDecline={() => void decline()}
        returnFocus={returnFocus}
        fallbackFocus={fallbackFocus}
      />
    </PlaceRequestsShell>
  );
}
