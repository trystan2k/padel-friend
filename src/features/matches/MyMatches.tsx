import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Notice } from '../../components/ui/Notice/Notice';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { useRouteRefresh } from '../../lib/use-route-refresh';
import type { MatchesData } from './load-matches';
import { callerParticipation, eventWaitingFor } from './match-card-model';
import type { MatchEventListItem } from './match-contracts';
import {
  MATCH_INVITATION_ERROR_COPY,
  type InvitationErrorCode,
  type InvitationResult
} from './match-invitation-model';
import { matchListStyles as s } from './match-list.styles';
import { MatchCard } from './MatchCard';
import { MatchDays, zonesOf } from './MatchDays';
import { LoadMoreMatches, MatchListOffline, MatchListStatus } from './MatchListStatus';
import { mySections } from './my-matches-model';
import { isSettledError, useInvitationResponse } from './use-invitation-response';
import { useMatchListing } from './use-match-listing';

const HEADING = 'matches-reply';

/** What the server answered, said above the list. */
type Answer =
  | { kind: 'declined' }
  | { kind: 'accepted'; result: Extract<InvitationResult, { status: 'accepted' }> }
  | { kind: 'error'; code: InvitationErrorCode };

/** The My matches tab (frames uePpj and ylbEe): what needs a reply, the next match, then days. */
export function MyMatches({
  data,
  latest,
  notices,
  titleRef
}: {
  data: MatchesData;
  /** The route's last read; `data` stays behind it when it got no response. */
  latest: MatchesData['list'];
  notices: (reread: () => Promise<boolean>) => ReactNode;
  /** The page's `h1`, for when the reply section is gone. */
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useTranslation();
  const listing = useMatchListing('my', data.list, latest);
  const { busy, respond } = useInvitationResponse();
  const [answer, setAnswer] = useState<(Answer & { eventId: string }) | null>(null);
  const [failed, setFailed] = useState<{ eventId: string; code: InvitationErrorCode } | null>(null);
  const [declined, setDeclined] = useState<readonly string[]>([]);
  /** Where focus goes once an answered card may be gone. */
  const [focusAfter, setFocusAfter] = useState<{
    /** The reply that followed the answered one. */
    eventId: string | null;
    /** The read still to be followed by the re-read; null when the re-read failed. */
    stale: MatchesData['list'] | null;
  } | null>(null);
  const focused = useRef<typeof focusAfter>(null);
  // Re-reading would drop the pages added with "Load more", or race an answer.
  useRouteRefresh({
    scope: 'matches:my',
    enabled: listing.extraPages === 0 && !listing.loading && !busy
  });

  const sections = mySections(listing.lead ?? { reply: [], next: null }, listing.items);
  const reply = sections.reply.filter(
    (event) => !declined.includes(event.caller_invitation?.id ?? '')
  );
  const { next, rest } = sections;
  const all = [...reply, ...(next ? [next] : []), ...rest];
  const showZone = zonesOf(all);
  const asOf = listing.asOf ?? '';

  // The router can commit the re-read after `invalidate` resolves.
  useEffect(() => {
    if (!focusAfter || focused.current === focusAfter || focusAfter.stale === latest) return;
    focused.current = focusAfter;
    const following =
      focusAfter.eventId &&
      document.querySelector<HTMLElement>(`[data-reply="${focusAfter.eventId}"] h3 a`);
    (following || document.getElementById(HEADING) || titleRef.current)?.focus();
  }, [focusAfter, latest, titleRef]);

  async function send(event: MatchEventListItem, response: 'accept' | 'decline') {
    const invitation = event.caller_invitation;
    if (!invitation) return;
    const eventId = event.event_id;
    const following = reply[reply.indexOf(event) + 1]?.event_id ?? null;
    setAnswer(null);
    setFailed(null);
    const outcome = await respond(
      { event_id: eventId, invitation_id: invitation.id, response },
      async (result) => {
        if (result.status === 'error' && !isSettledError(result.code)) {
          setFailed({ eventId, code: result.code });
          // The outcome is unknown.
          if (result.code === 'unavailable') await listing.reread();
          return;
        }
        const reread = await listing.reread();
        if (result.status === 'declined') setDeclined((ids) => [...ids, invitation.id]);
        setAnswer(
          result.status === 'accepted'
            ? { eventId, kind: 'accepted', result }
            : result.status === 'declined'
              ? { eventId, kind: 'declined' }
              : {
                  eventId,
                  kind: 'error',
                  code: result.status === 'error' ? result.code : 'expired'
                }
        );
        setFocusAfter({ eventId: following, stale: reread ? latest : null });
      }
    );
    if (outcome === 'offline') setFailed({ eventId, code: 'unavailable' });
  }

  /** "You're in" only for a confirmed place; what a waiting player waits for needs the row. */
  function answerText(value: Answer & { eventId: string }): string {
    if (value.kind === 'declined') return t('matches.reply.declined');
    if (value.kind === 'error') return t(MATCH_INVITATION_ERROR_COPY[value.code]);
    const { registration } = value.result;
    if (registration.lifecycle === 'pending') return t('matches.reply.sent');
    const row = all.find((event) => event.event_id === value.eventId);
    const participation = (row && callerParticipation(row)) ?? registration.participation;
    if (participation === 'playing') return t('matches.pills.youreIn');
    if (participation !== 'reserve' || !row) return t('matches.reply.accepted');
    if (eventWaitingFor(row) === 'group') return t('matches.reply.filling');
    return row.caller_reserve_position
      ? t('matches.reply.reservePlace', { position: row.caller_reserve_position })
      : t('matches.reply.reserve');
  }

  function actionsOf(event: MatchEventListItem) {
    const venue = event.venue_name;
    if (callerParticipation(event) === 'reconfirmation_required')
      return (
        <ButtonLink
          to="/matches/$eventId"
          params={{ eventId: event.event_id }}
          size="sm"
          aria-label={t('matches.reply.checkName', { venue })}
        >
          {t('matches.reply.check')}
        </ButtonLink>
      );
    return (['decline', 'accept'] as const).map((response) => (
      <Button
        key={response}
        variant={response === 'accept' ? 'primary' : 'secondary'}
        size="sm"
        disabled={busy}
        focusableWhenDisabled
        aria-label={t(`matches.reply.${response}Name`, { venue })}
        onClick={() => void send(event, response)}
      >
        {t(`matches.reply.${response}`)}
      </Button>
    ));
  }

  const card = { asOf, context: 'my', showZone } as const;
  const empty = !listing.failed && !listing.cursor && all.length === 0;

  return (
    <div {...stylex.props(s.content, s.headGap)}>
      {notices(listing.reread)}
      <MatchListOffline listing={listing} />
      <MatchListStatus listing={listing} />
      <output {...stylex.props(answer ? s.status : accessibilityStyles.visuallyHidden)}>
        {answer && (
          <Notice tone={answer.kind === 'error' ? 'warning' : 'success'}>
            {answerText(answer)}
          </Notice>
        )}
      </output>
      {reply.length > 0 && (
        <section aria-labelledby={HEADING} {...stylex.props(s.group)}>
          <SectionHeader level={2} id={HEADING} focusable title={t('matches.reply.title')} />
          {reply.map((event) => (
            <div key={event.event_id} data-reply={event.event_id}>
              <MatchCard
                {...card}
                event={event}
                dateInTime
                actions={actionsOf(event)}
                message={
                  failed?.eventId === event.event_id
                    ? t(MATCH_INVITATION_ERROR_COPY[failed.code])
                    : undefined
                }
              />
            </div>
          ))}
        </section>
      )}
      {next && (
        <section aria-labelledby="matches-next" {...stylex.props(s.group)}>
          <SectionHeader level={2} id="matches-next" title={t('matches.nextMatch')} />
          <MatchCard {...card} event={next} variant="next" />
        </section>
      )}
      <MatchDays items={rest} asOf={asOf} context="my" showZone={showZone} />
      {empty && (
        <EmptyState
          icon="calendar-search"
          title={t('matches.empty.my')}
          body={t('matches.emptyHint.my')}
          actions={[
            <ButtonLink
              key="find"
              to="/matches"
              search={{ community: listing.filters.community_id ?? undefined }}
              variant="secondary"
              size="md"
            >
              {t('matches.empty.find')}
            </ButtonLink>,
            <ButtonLink key="create" to="/matches/create" size="md">
              {t('matches.create')}
            </ButtonLink>
          ]}
        />
      )}
      <LoadMoreMatches listing={listing} />
    </div>
  );
}
