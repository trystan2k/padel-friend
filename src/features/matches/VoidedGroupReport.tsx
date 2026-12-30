import * as stylex from '@stylexjs/stylex';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card/Card';
import { Disclosure } from '../../components/ui/Disclosure/Disclosure';
import { FactList } from '../../components/ui/FactList/FactList';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { historyStyles as h } from '../statistics/statistics-history.styles';
import type { MatchEventDetail } from './match-contracts';
import { resultScreenStyles as screen } from './match-result-screen.styles';
import type { ResultProposal } from './match-result-model';
import type { ResultCorrectionsData } from './MatchResultCorrections';
import { MatchResultScoreboard } from './MatchResultScoreboard';
import { ReportScreen, useConfirmationFact, type SharePlatform } from './ReportScreen';
import { formatResultMoment } from './result-rules';

/**
 * Frame ZW4NG: the report of a voided result. The server serves no report for it, so it is drawn
 * from the results and decisions the match page has read.
 */
export function VoidedGroupReport({
  event,
  proposal,
  corrections,
  sharePlatform
}: {
  event: MatchEventDetail;
  proposal: ResultProposal;
  corrections: ResultCorrectionsData;
  sharePlatform?: SharePlatform;
}) {
  const { t, i18n } = useTranslation();
  const aboutId = useId();
  const timelineId = useId();
  const confirmationFact = useConfirmationFact();
  const callerId = corrections.callerId ?? null;
  const moment = (instant: string, dateOnly = false) =>
    formatResultMoment(instant, i18n.language, event.timezone, { dateOnly });
  const name = (value: string | null | undefined) => value ?? t('matches.results.unknownPlayer');

  const { confirmation, version_timeline: versions, teams } = proposal;
  const players = [...teams.team_a, ...teams.team_b];
  const playerName = (id: string | null) =>
    players.find((player) => player.user_id === id)?.display_name ?? null;
  const approver = confirmation && {
    user_id: confirmation.actor_id,
    display_name: playerName(confirmation.actor_id)
  };
  const voidedAt = (
    corrections.amendments.find(
      (item) =>
        item.proposal_id === proposal.proposal_id &&
        item.lifecycle === 'applied' &&
        item.resolution?.decision === 'void'
    )?.resolution ??
    corrections.resolutions?.find(
      (item) => item.proposal_id === proposal.proposal_id && item.decision === 'void'
    )
  )?.decided_at;

  const by = (who: string | null | undefined) =>
    t('statistics.detail.timeline.by', { name: name(who) });
  const timeline: { key: string; title: string; actor?: string; at?: string }[] = [
    ...versions.flatMap((entry) => [
      {
        key: `version-${entry.version}`,
        title: t(`statistics.detail.timeline.${entry.version > 1 ? 'corrected' : 'submitted'}`, {
          version: entry.version
        }),
        actor: by(entry.submitted_by_name),
        at: entry.submitted_at
      },
      ...entry.decisions
        .filter((decision) => decision.decision === 'approve')
        .map((decision) => ({
          key: `approval-${entry.version}-${decision.reviewer_id}`,
          title: t('statistics.detail.timeline.approved'),
          actor: by(decision.reviewer_name),
          at: decision.decided_at
        }))
    ]),
    ...(confirmation
      ? [
          {
            key: 'confirmed',
            title: t(
              `statistics.detail.timeline.${confirmation.source === 'AUTO_48H' ? 'confirmedAuto' : 'confirmedManual'}`
            ),
            at: confirmation.confirmed_at
          }
        ]
      : []),
    { key: 'voided', title: t('matches.results.voided.heading'), at: voidedAt }
  ];

  return (
    <ReportScreen
      eventId={proposal.event_id}
      groupId={proposal.proposal_id}
      sharePlatform={sharePlatform}
    >
      <PageHeading
        title={t('matches.results.voided.heading')}
        body={t('matches.results.voided.intro')}
      />
      <MatchResultScoreboard
        proposal={proposal}
        callerId={callerId}
        title={event.venue_name}
        place={[
          moment(proposal.played_at_utc, true),
          t('matches.results.group', { number: proposal.group_number }),
          event.event_type !== 'competitive' && t('matches.results.entry.friendly'),
          event.competition_status === 'ranked' && t('matches.competition.ranked')
        ]
          .filter(Boolean)
          .join(' · ')}
        phase="voided"
      />
      {confirmation && (
        <section aria-labelledby={aboutId} {...stylex.props(screen.section)}>
          <SectionHeader title={t('statistics.detail.report.about')} level={2} id={aboutId} />
          <FactList
            aria-labelledby={aboutId}
            facts={[
              confirmationFact({
                source: confirmation.source,
                approver,
                callerId,
                moment: moment(confirmation.confirmed_at)
              })
            ]}
          />
        </section>
      )}
      <Disclosure title={t('statistics.detail.report.more')}>
        <Card>
          <dl {...stylex.props(h.facts)}>
            <dt {...stylex.props(h.factLabel)}>{t('statistics.detail.summary.venue')}</dt>
            <dd {...stylex.props(h.factValue)}>
              {event.venue_name}
              {proposal.court_label && (
                <> · {t('statistics.detail.summary.court', { label: proposal.court_label })}</>
              )}
            </dd>
            <dt {...stylex.props(h.factLabel)}>{t('statistics.detail.summary.played')}</dt>
            <dd {...stylex.props(h.factValue)}>
              <time dateTime={proposal.played_at_utc}>{moment(proposal.played_at_utc)}</time>
            </dd>
            <dt {...stylex.props(h.factLabel)}>{t('statistics.detail.summary.type')}</dt>
            <dd {...stylex.props(h.factValue)}>{t(`matches.type.${event.event_type}`)}</dd>
          </dl>
        </Card>
        <section aria-labelledby={timelineId} {...stylex.props(screen.section)}>
          <SectionHeader
            title={t('statistics.detail.sections.timeline')}
            level={2}
            id={timelineId}
          />
          <Card>
            <ol {...stylex.props(h.timeline)}>
              {timeline.map((entry) => (
                <li key={entry.key}>
                  <strong>{entry.title}</strong>
                  {entry.actor && <> {entry.actor}</>}
                  <br />
                  {entry.at && (
                    <time dateTime={entry.at} {...stylex.props(h.copy)}>
                      {moment(entry.at)}
                    </time>
                  )}
                </li>
              ))}
            </ol>
          </Card>
        </section>
      </Disclosure>
    </ReportScreen>
  );
}
