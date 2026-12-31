import * as stylex from '@stylexjs/stylex';
import { Card } from '../../components/ui/Card/Card';
import { controlStyles } from '../../components/ui/control.styles';
import { Disclosure } from '../../components/ui/Disclosure/Disclosure';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Button } from '../../components/ui/Button/Button';
import { Notice } from '../../components/ui/Notice/Notice';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type { MatchEventDetail } from './match-contracts';
import type { ResultProposal } from './match-result-model';
import { MatchResultGroups } from './MatchResultGroups';
import { MatchResultCorrections, type ResultCorrectionsData } from './MatchResultCorrections';
import { MatchResultReview } from './MatchResultReview';
import type { SettledDecision } from './DisputeDecisionPage';
import { MatchResultRatingChanges } from './MatchResultRatingChanges';
import { resultPhase } from './result-rules';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import {
  matchResultReviewStyles as reviewStyles,
  matchResultStyles as s
} from './match-result.styles';
import { useMatchResultFreshness } from './use-match-result-freshness';
import { useAwaitingRead } from './awaiting-result-read';
import { AwaitingReadNote } from './AwaitingReadNote';

export function MatchResultDetail({
  event,
  proposals,
  canRecord,
  onRefresh,
  proposalsError = false,
  corrections,
  settled,
  selectedGroup
}: {
  event: MatchEventDetail;
  proposals: ResultProposal[];
  canRecord: boolean;
  onRefresh: () => void | Promise<void>;
  proposalsError?: boolean;
  corrections?: ResultCorrectionsData;
  /** The dispute the admin has just settled. */
  settled?: SettledDecision;
  /** The group a link to a match with several groups names. */
  selectedGroup?: number;
}) {
  const { t, i18n } = useTranslation();
  const awaiting = useAwaitingRead(event.event_id, event.as_of);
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
  const chips = (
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
  );
  const title = event.notes ?? event.venue_name;
  const schedule = (
    <>
      {t('matches.results.overviewDate', {
        weekday: weekday.format(starts),
        date: date.format(starts)
      })}{' '}
      · {time.format(starts)}
      {event.duration_minutes !== null && (
        <>–{time.format(new Date(starts.getTime() + event.duration_minutes * 60_000))}</>
      )}
    </>
  );
  const map = (
    <a
      href={event.maps_url}
      target="_blank"
      rel="noopener noreferrer"
      {...stylex.props(shell.maps)}
    >
      {t('matches.results.openMap')}
    </a>
  );
  const overview = (
    <section aria-labelledby="match-overview-heading" {...stylex.props(shell.hero)}>
      {event.photo_url && (
        <img
          src={event.photo_url}
          alt={t('matches.card.photoAlt')}
          {...stylex.props(shell.image)}
        />
      )}
      {chips}
      <div {...stylex.props(shell.heroBody)}>
        <h2 id="match-overview-heading" {...stylex.props(shell.title, shell.venue)}>
          {title}
        </h2>
        <p {...stylex.props(shell.schedule)}>{schedule}</p>
      </div>
      <div {...stylex.props(shell.venueCard)}>
        <span {...stylex.props(shell.venueText)}>
          <span {...stylex.props(shell.venueName)}>{event.venue_name}</span>
          {event.court_notes && <span {...stylex.props(shell.note)}>{event.court_notes}</span>}
        </span>
        {map}
      </div>
    </section>
  );
  // Frame u0AZIu: what "Match details" opens to under a result, without the photo and venue row.
  const summary = (
    <Card render={<section />} aria-labelledby="match-summary-heading" xstyle={shell.summary}>
      {chips}
      <h2 id="match-summary-heading" {...stylex.props(shell.title, shell.summaryTitle)}>
        {title}
      </h2>
      <p {...stylex.props(shell.copy)}>{schedule}</p>
      {event.court_notes && <p {...stylex.props(shell.note)}>{event.court_notes}</p>}
      {map}
    </Card>
  );
  const notice = settled && (
    <Notice tone="success" render={<output />}>
      {t(`matches.results.dispute.${settled === 'void' ? 'wasVoided' : 'kept'}`)}
    </Notice>
  );
  // A voided result has no report: the server no longer serves it.
  const voided = (proposal: ResultProposal) =>
    resultPhase(proposal, {
      now: Date.parse(event.as_of),
      resolutions: corrections?.resolutions ?? [],
      amendments: corrections?.amendments ?? []
    }) === 'voided';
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
        {notice}
        {overview}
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
                <div
                  key={proposal.proposal_id}
                  id={`result-group-${groupNumber}`}
                  tabIndex={-1}
                  {...stylex.props(
                    reviewStyles.groupStack,
                    controlStyles.focusRing,
                    reviewStyles.groupTarget
                  )}
                >
                  {proposal.status === 'confirmed' && !voided(proposal) && (
                    <ButtonLink
                      variant="secondary"
                      size="md"
                      to="/matches/$eventId/groups/$groupId"
                      params={{ eventId: event.event_id, groupId: proposal.proposal_id }}
                    >
                      {t('statistics.detail.report.title')}
                    </ButtonLink>
                  )}
                  {card ?? (
                    <MatchResultReview
                      eventId={event.event_id}
                      event={event}
                      proposal={proposal}
                      timezone={event.timezone}
                      asOf={event.as_of}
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
                  <StatusBadge>{t('matches.results.awaitingResult')}</StatusBadge>
                </header>
                {awaiting && canRecord && <AwaitingReadNote />}
                {canRecord && (
                  <ButtonLink
                    variant="secondary"
                    size="sm"
                    disabled={awaiting}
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
      </div>
    </main>
  );
  if (!proposalsError && expectedGroups > 1)
    return (
      <MatchResultGroups
        event={event}
        proposals={proposals}
        canRecord={canRecord}
        corrections={corrections}
        selected={selectedGroup}
        notice={notice}
        details={summary}
        onRefresh={onRefresh}
      />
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
        details: <Disclosure title={t('matches.results.matchDetails')}>{summary}</Disclosure>,
        page,
        notice
      }}
    />
  );
}
