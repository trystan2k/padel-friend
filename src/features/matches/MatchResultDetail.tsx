import * as stylex from '@stylexjs/stylex';
import { Card } from '../../components/ui/Card/Card';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Button } from '../../components/ui/Button/Button';
import { Notice } from '../../components/ui/Notice/Notice';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type { MatchEventDetail } from './match-contracts';
import type { ResultProposal } from './match-result-model';
import { MatchResultCorrections, type ResultCorrectionsData } from './MatchResultCorrections';
import { MatchResultReview } from './MatchResultReview';
import type { SettledDecision } from './DisputeDecisionPage';
import { resultScreenStyles } from './match-result-screen.styles';
import { MatchResultRatingChanges } from './MatchResultRatingChanges';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import {
  matchResultReviewStyles as reviewStyles,
  matchResultStyles as s
} from './match-result.styles';
import { useMatchResultFreshness } from './use-match-result-freshness';

export function MatchResultDetail({
  event,
  proposals,
  canRecord,
  onRefresh,
  proposalsError = false,
  corrections,
  settled
}: {
  event: MatchEventDetail;
  proposals: ResultProposal[];
  canRecord: boolean;
  onRefresh: () => void | Promise<void>;
  proposalsError?: boolean;
  corrections?: ResultCorrectionsData;
  /** The dispute the admin has just settled. */
  settled?: SettledDecision;
}) {
  const { t, i18n } = useTranslation();
  // The sticky action bar's mount point, for the one group that waits for the viewer.
  const [actionBarSlot, setActionBarSlot] = useState<HTMLElement | null>(null);
  useMatchResultFreshness({
    eventId: event.event_id,
    asOf: event.as_of,
    proposals,
    onRefresh
  });
  const expectedGroups = event.result_summary.expected_group_count;
  const groups = Array.from({ length: expectedGroups }, (_, index) => index + 1);
  const proposalsByGroup = new Map(proposals.map((proposal) => [proposal.group_number, proposal]));
  // One result for the whole match has screens of its own (frames sLXK7, DsXAh, alZmm).
  const single = !proposalsError && expectedGroups === 1 && proposals.length === 1;
  const waiting = proposals.filter((proposal) => proposal.can_approve);
  const barGroup = !single && waiting.length === 1 ? waiting[0]!.group_number : null;
  const callerId = corrections?.callerId ?? null;
  const starts = new Date(event.starts_at);
  const locale = i18n.language === 'en' ? 'en-GB' : i18n.language;
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: event.timezone
  });
  const weekday = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    timeZone: event.timezone
  });
  const time = new Intl.DateTimeFormat(locale, {
    timeStyle: 'short',
    timeZone: event.timezone
  });
  const overview = (
    <section aria-labelledby="match-overview-heading" {...stylex.props(shell.hero)}>
      {event.photo_url && (
        <img
          src={event.photo_url}
          alt={t('matches.card.photoAlt')}
          {...stylex.props(shell.image)}
        />
      )}
      <div {...stylex.props(shell.chips)}>
        <StatusBadge tone={event.event_type === 'competitive' ? 'positive' : 'neutral'}>
          {t(`matches.type.${event.event_type}`)}
        </StatusBadge>
        <StatusBadge>
          {t(
            event.event_type === 'competitive'
              ? 'matches.results.globalRating'
              : 'matches.results.friendlyType'
          )}
        </StatusBadge>
        <StatusBadge>{t(`matches.detail.visibility.${event.visibility}`)}</StatusBadge>
      </div>
      <div {...stylex.props(shell.heroBody)}>
        <h2 id="match-overview-heading" {...stylex.props(shell.title, shell.venue)}>
          {event.notes ?? event.venue_name}
        </h2>
        <p {...stylex.props(shell.schedule)}>
          {t('matches.results.overviewDate', {
            weekday: weekday.format(starts),
            date: date.format(starts)
          })}{' '}
          · {time.format(starts)}
          {event.duration_minutes !== null && (
            <>–{time.format(new Date(starts.getTime() + event.duration_minutes * 60_000))}</>
          )}
        </p>
      </div>
      <div {...stylex.props(shell.venueCard)}>
        <span {...stylex.props(shell.venueText)}>
          <span {...stylex.props(shell.venueName)}>{event.venue_name}</span>
          {event.court_notes && <span {...stylex.props(shell.note)}>{event.court_notes}</span>}
        </span>
        <a
          href={event.maps_url}
          target="_blank"
          rel="noopener noreferrer"
          {...stylex.props(shell.maps)}
        >
          {t('matches.results.openMap')}
        </a>
      </div>
    </section>
  );
  const page = (card?: ReactNode) => (
    <main
      data-result-route="lifecycle"
      data-route-chrome="navigation"
      {...stylex.props(stylex.defaultMarker(), shell.page)}
    >
      <TopBar
        title={t('matches.detail.barTitle')}
        headingId="match-detail-heading"
        back={{ to: '/matches', label: t('matches.back') }}
      />
      <div {...stylex.props(shell.groups)}>
        {settled && (
          <Notice tone="success" render={<output />}>
            {t(`matches.results.dispute.${settled === 'void' ? 'wasVoided' : 'kept'}`)}
          </Notice>
        )}
        {overview}
        {!(single && proposals[0]?.status === 'pending') && (
          <section
            aria-label={t('matches.results.resolution.title')}
            {...stylex.props(
              reviewStyles.resolutionBanner,
              event.result_summary.result_resolution === 'completed' &&
                reviewStyles.resolutionComplete
            )}
          >
            <strong>
              {t(
                `matches.results.resolution.${event.result_summary.result_resolution === 'awaiting_results' ? 'awaitingResults' : event.result_summary.result_resolution === 'partially_resolved' ? 'partiallyResolved' : 'completed'}`
              )}
            </strong>
            <span>
              {t('matches.results.resolution.progress', {
                confirmed: event.result_summary.confirmed_group_count,
                expected: expectedGroups
              })}
            </span>
          </section>
        )}
        {proposalsError && (
          <Card render={<section />} role="alert" xstyle={s.card}>
            <p {...stylex.props(s.copy)}>{t('matches.results.errors.unavailable')}</p>
            <Button variant="secondary" size="sm" onClick={() => void onRefresh()}>
              {t('matches.results.reload')}
            </Button>
          </Card>
        )}
        {!proposalsError &&
          groups.map((groupNumber) => {
            const proposal = proposalsByGroup.get(groupNumber);
            if (proposal)
              return (
                <div key={proposal.proposal_id} id={`result-group-${groupNumber}`} tabIndex={-1}>
                  {proposal.status === 'confirmed' && (
                    <ButtonLink
                      variant="secondary"
                      size="sm"
                      to="/matches/$eventId/groups/$groupId"
                      params={{ eventId: event.event_id, groupId: proposal.proposal_id }}
                    >
                      {t('statistics.history.viewDetails')}
                    </ButtonLink>
                  )}
                  {card ?? (
                    <MatchResultReview
                      eventId={event.event_id}
                      proposal={proposal}
                      timezone={event.timezone}
                      asOf={event.as_of}
                      compact={expectedGroups > 1}
                      actionSlot={groupNumber === barGroup ? actionBarSlot : undefined}
                      callerId={callerId}
                      disputes={corrections}
                      onRefresh={onRefresh}
                    />
                  )}
                </div>
              );
            return (
              <Card
                render={<article />}
                key={groupNumber}
                id={`result-group-${groupNumber}`}
                tabIndex={-1}
                xstyle={reviewStyles.resultCard}
              >
                <header {...stylex.props(reviewStyles.resultHeader)}>
                  <h3 {...stylex.props(reviewStyles.groupHeading)}>
                    {t('matches.results.group', { number: groupNumber })}
                  </h3>
                  <span {...stylex.props(reviewStyles.statusBadge, reviewStyles.statusAwaiting)}>
                    {t('matches.results.awaitingResult')}
                  </span>
                </header>
                {canRecord && (
                  <ButtonLink
                    variant="secondary"
                    size="sm"
                    to="/matches/$eventId/record"
                    params={{ eventId: event.event_id }}
                    search={{ correctionProposalId: undefined, groupNumber }}
                  >
                    {t('matches.results.title')}
                  </ButtonLink>
                )}
              </Card>
            );
          })}
        {!proposalsError && corrections && (
          <MatchResultCorrections
            event={event}
            proposals={proposals}
            corrections={corrections}
            onRefresh={onRefresh}
          />
        )}
        {!proposalsError &&
          event.event_type === 'competitive' &&
          event.result_summary.confirmed_group_count > 0 && (
            <MatchResultRatingChanges
              key={event.result_summary.confirmed_group_count}
              eventId={event.event_id}
              revision={Math.max(
                0,
                ...(corrections?.amendments.map((item) => item.repair?.committed_revision ?? 0) ??
                  [])
              )}
            />
          )}
        {barGroup !== null && <div ref={setActionBarSlot} {...stylex.props(shell.barSlot)} />}
      </div>
    </main>
  );
  if (!single) return page();
  const proposal = proposals[0]!;
  return (
    <MatchResultReview
      key={proposal.proposal_id}
      eventId={event.event_id}
      proposal={proposal}
      timezone={event.timezone}
      asOf={event.as_of}
      callerId={callerId}
      disputes={corrections}
      onRefresh={onRefresh}
      screen={{
        event,
        isAdmin: corrections?.isAdmin === true,
        details: (
          <details>
            <summary {...stylex.props(s.summary)}>{t('matches.results.matchDetails')}</summary>
            <div {...stylex.props(resultScreenStyles.section)}>{overview}</div>
          </details>
        ),
        page
      }}
    />
  );
}
