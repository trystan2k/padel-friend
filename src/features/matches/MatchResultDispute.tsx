import * as stylex from '@stylexjs/stylex';
import { useId, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { FactList, type Fact } from '../../components/ui/FactList/FactList';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import type { MatchEventDetail } from './match-contracts';
import type { ResultProposal } from './match-result-model';
import { resultScreenStyles as s } from './match-result-screen.styles';
import type { ResultDisputeResolution } from './result-dispute-model';
import { disputeReasonKey, formatResultMoment, shortName } from './result-rules';

/** Why it is disputed and what happens now (frame Y0p4Wr), for any reader of the result. */
export function DisputeFacts({
  proposal,
  callerId,
  timezone,
  ...props
}: {
  proposal: Pick<ResultProposal, 'dispute_evidence' | 'review_deadline_at'>;
  callerId: string | null;
  timezone: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}) {
  const { t, i18n } = useTranslation();
  const evidence = proposal.dispute_evidence;
  const facts: Fact[] = [];
  if (evidence) {
    const reason = disputeReasonKey(evidence.reason_code);
    facts.push({
      key: 'reason',
      icon: 'flag',
      tone: 'red',
      title:
        evidence.rejector_id === callerId
          ? t(`matches.results.dispute.youSaid.${reason}`)
          : t(`matches.results.settle.says.${reason}`, {
              name: shortName(evidence.rejector_name) ?? t('matches.results.unknownPlayer')
            }),
      meta: evidence.reason_note && `“${evidence.reason_note}”`
    });
  }
  const weekday = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, {
    weekday: 'long',
    timeZone: timezone
  }).format(new Date(proposal.review_deadline_at));
  facts.push(
    {
      key: 'deadline',
      icon: 'pause',
      title: t('matches.results.dispute.deadlineOff', { weekday }),
      meta: t('matches.results.dispute.cannotConfirm')
    },
    {
      key: 'admin',
      icon: 'gavel',
      title: t('matches.results.dispute.adminDecides'),
      meta: t('matches.results.dispute.adminOptions')
    }
  );
  return <FactList {...props} facts={facts} />;
}

/** What a voided result changes: nothing (frame kLPas). */
export function VoidedFacts({
  event,
  resolution,
  ...props
}: {
  event: Pick<MatchEventDetail, 'competition_status' | 'league_name' | 'timezone'>;
  /** The admin's decision, for its moment. */
  resolution: Pick<ResultDisputeResolution, 'decided_at'> | undefined;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}) {
  const { t, i18n } = useTranslation();
  const league = event.competition_status === 'ranked' ? event.league_name?.trim() : null;
  const facts: Fact[] = [
    {
      key: 'nobody',
      icon: 'circle-slash',
      title: t('matches.results.voided.countsForNobody'),
      meta: t('matches.results.voided.noWinner')
    }
  ];
  if (league)
    facts.push({
      key: 'league',
      icon: 'scale',
      title: t('matches.results.voided.leagueIgnores', { league }),
      meta: t('matches.results.voided.noLeagueResult')
    });
  facts.push({
    key: 'admin',
    icon: 'gavel',
    title: t('matches.results.voided.adminDecided'),
    meta: resolution && formatResultMoment(resolution.decided_at, i18n.language, event.timezone)
  });
  return <FactList {...props} facts={facts} />;
}

/** The screen of a result that is disputed or voided: heading, score, then what it means. */
export function MatchResultHalted({
  title,
  body,
  sectionTitle,
  headingRef,
  children,
  facts
}: {
  title: string;
  body: string;
  sectionTitle: string;
  headingRef?: Ref<HTMLHeadingElement>;
  /** The score and any notice. */
  children: ReactNode;
  /** `DisputeFacts` or `VoidedFacts`, named after the section. */
  facts: ReactNode;
}) {
  const headingId = useId();
  return (
    <>
      <PageHeading headingRef={headingRef} title={title} body={body} />
      {children}
      <section aria-labelledby={headingId} {...stylex.props(s.section)}>
        <SectionHeader title={sectionTitle} level={2} id={headingId} />
        {facts}
      </section>
    </>
  );
}
