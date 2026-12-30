import * as stylex from '@stylexjs/stylex';
import { useId, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card/Card';
import { FactList } from '../../components/ui/FactList/FactList';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { ProgressMeter } from '../../components/ui/ProgressMeter/ProgressMeter';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import type { ResultSubmission } from './match-result-model';
import { resultScreenStyles as s } from './match-result-screen.styles';
import {
  formatResultMoment,
  REVIEW_HOURS,
  reviewClock,
  shortName,
  type pendingStakes,
  type ResultPhase
} from './result-rules';
import { useResultClock } from './use-result-clock';

/** The "Nothing counts yet" row, naming only what the answer can still change. */
export function useNothingCountsFact(stakes: ReturnType<typeof pendingStakes>) {
  const { t } = useTranslation();
  return {
    key: 'nothing',
    icon: 'pause' as const,
    title: t('matches.results.sent.nothingCounts'),
    meta:
      stakes &&
      t(`matches.results.sent.${stakes === 'level_league' ? 'noChanges' : 'noLevelChanges'}`)
  };
}

/**
 * Frames alZmm and JXjNs: a result that waits, for someone with nothing to answer. Past its
 * deadline, or when it cannot become official, only the heading and the score stay.
 */
export function MatchResultSent({
  proposal,
  phase,
  timezone,
  asOf,
  stakes,
  sender,
  headingRef,
  children
}: {
  proposal: Pick<
    ResultSubmission,
    'proposal_id' | 'version' | 'submitted_at' | 'review_deadline_at'
  >;
  phase: Extract<ResultPhase, 'pending' | 'confirming' | 'ranked_blocked'>;
  timezone: string;
  asOf: string;
  stakes: ReturnType<typeof pendingStakes>;
  /** Somebody else sent it; left out for the viewer's own result. */
  sender?: { name: string | null };
  headingRef?: Ref<HTMLHeadingElement>;
  /** The score and any notice. */
  children?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const headingId = useId();
  const nothingCounts = useNothingCountsFact(stakes);
  const now = useResultClock(asOf, { subject: `${proposal.proposal_id}:${proposal.version}` });
  const clock = reviewClock({
    submittedAt: proposal.submitted_at,
    deadlineAt: proposal.review_deadline_at,
    now
  });
  const name = sender && shortName(sender.name);
  const body = [
    sender && (name ? t('matches.results.sent.by', { name }) : t('matches.results.sent.byUnknown')),
    phase === 'pending' &&
      t('matches.results.clock.confirmsItselfSentence', {
        moment: formatResultMoment(proposal.review_deadline_at, i18n.language, timezone)
      })
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <>
      <PageHeading
        headingRef={headingRef}
        title={
          phase === 'confirming'
            ? t('matches.results.clock.confirming')
            : phase === 'pending' && clock.lastDay
              ? t('matches.results.clock.hoursLeft', { count: clock.hoursLeft })
              : t('matches.results.sent.title')
        }
        body={body}
      />
      {children}
      {phase === 'pending' && (
        <>
          <Card>
            <ProgressMeter
              label={t('matches.results.clock.meterLabel')}
              value={clock.hoursPassed}
              max={REVIEW_HOURS}
              valueText={t('matches.results.clock.meter', {
                passed: clock.hoursPassed,
                total: REVIEW_HOURS
              })}
            />
          </Card>
          <section aria-labelledby={headingId} {...stylex.props(s.section)}>
            <SectionHeader title={t('matches.results.sent.untilThen')} level={2} id={headingId} />
            <FactList
              aria-labelledby={headingId}
              facts={[
                nothingCounts,
                {
                  key: 'dispute',
                  icon: 'flag',
                  title: t('matches.results.sent.canDispute'),
                  meta: t('matches.results.sent.adminDecides')
                }
              ]}
            />
          </section>
        </>
      )}
    </>
  );
}
