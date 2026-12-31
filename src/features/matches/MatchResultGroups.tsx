import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { controlStyles } from '../../components/ui/control.styles';
import { Disclosure } from '../../components/ui/Disclosure/Disclosure';
import { FactList } from '../../components/ui/FactList/FactList';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { Notice } from '../../components/ui/Notice/Notice';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { ResultRow } from '../../components/ui/ResultRow/ResultRow';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { useAwaitingRead } from './awaiting-result-read';
import { AwaitingReadNote } from './AwaitingReadNote';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type { MatchEventDetail } from './match-contracts';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import type { ResultProposal } from './match-result-model';
import { resultScreenStyles as screen } from './match-result-screen.styles';
import { matchResultReviewStyles as review } from './match-result.styles';
import { MatchResultCorrections, type ResultCorrectionsData } from './MatchResultCorrections';
import { MatchResultRatingChanges } from './MatchResultRatingChanges';
import { MatchResultReview } from './MatchResultReview';
import {
  resultOutcome,
  resultPhase,
  scoreText,
  shortName,
  viewerSide,
  whoCanAnswer,
  type ResultPhase,
  type ResultSide
} from './result-rules';

const STATUS = {
  pending: ['warning', 'amber'],
  confirming: ['warning', 'amber'],
  ranked_blocked: ['warning', 'amber'],
  disputed: ['warning', 'amber'],
  voided: ['neutral', 'neutral'],
  confirmed: ['positive', 'green']
} as const satisfies Record<ResultPhase, readonly [string, string]>;

/**
 * Frames GMcbD, u6KFJb and ehU5p: the results of a match with several groups. The viewer's own
 * group, or the one picked from the list, is on top with its actions; the others are rows.
 */
export function MatchResultGroups({
  event,
  proposals,
  canRecord,
  corrections,
  selected,
  notice,
  details,
  onRefresh
}: {
  event: MatchEventDetail;
  proposals: ResultProposal[];
  canRecord: boolean;
  corrections?: ResultCorrectionsData;
  /** The group the address names; a number outside the match is ignored. */
  selected?: number;
  /** The decision an admin has just taken. */
  notice?: ReactNode;
  /** The match overview, closed under the groups. */
  details: ReactNode;
  onRefresh: () => void | Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const listId = useId();
  const awaiting = useAwaitingRead(event.event_id, event.as_of);
  const [actionBarSlot, setActionBarSlot] = useState<HTMLElement | null>(null);
  const callerId = corrections?.callerId ?? null;
  const total = event.result_summary.expected_group_count;
  const groups = Array.from({ length: total }, (_, index) => index + 1);
  const byGroup = new Map(proposals.map((proposal) => [proposal.group_number, proposal]));
  const own = proposals.find((proposal) => viewerSide(proposal.teams, callerId))?.group_number;
  const picked = selected !== undefined && groups.includes(selected) ? selected : undefined;
  const main = picked ?? own;
  const now = Date.parse(event.as_of);
  const phaseOf = (proposal: ResultProposal) =>
    resultPhase(proposal, {
      now,
      resolutions: corrections?.resolutions ?? [],
      amendments: corrections?.amendments ?? []
    });

  // The server still counts a confirmed result that a correction has voided since.
  const confirmed =
    event.result_summary.confirmed_group_count -
    proposals.filter(
      (proposal) => proposal.status === 'confirmed' && phaseOf(proposal) === 'voided'
    ).length;

  // A group picked from the list takes focus where it now is.
  useEffect(() => {
    if (picked !== undefined) document.getElementById(`result-group-${picked}`)?.focus();
  }, [picked]);

  const intro = (() => {
    if (confirmed === total) return t('matches.results.groups.allConfirmedIntro');
    const mine = proposals.find((proposal) => proposal.can_approve);
    if (mine) {
      const answer = whoCanAnswer(mine, callerId);
      return answer?.code === 'pair'
        ? t('matches.results.groups.waitingYouOrPartner', {
            number: mine.group_number,
            partner: answer.partner ?? t('matches.results.unknownPlayer')
          })
        : t('matches.results.groups.waitingYou', { number: mine.group_number });
    }
    const first = (wanted: ResultPhase[]) =>
      proposals.find((proposal) => wanted.includes(phaseOf(proposal)))?.group_number;
    const pending = first(['pending', 'confirming', 'ranked_blocked']);
    if (pending !== undefined) return t('matches.results.groups.waiting', { number: pending });
    const disputed = first(['disputed']);
    if (disputed !== undefined)
      return t('matches.results.groups.waitingAdmin', { number: disputed });
    const missing = groups.find((number) => !byGroup.has(number));
    if (missing !== undefined)
      return t('matches.results.groups.waitingResult', { number: missing });
    // Nothing is waiting: what keeps the count short is a voided result.
    const voided = groups.filter((number) => phaseOf(byGroup.get(number)!) === 'voided');
    return t('matches.results.groups.voided', {
      count: voided.length,
      numbers: new Intl.ListFormat(i18n.language).format(voided.map(String))
    });
  })();

  const name = (player: { user_id: string; display_name: string | null }) =>
    player.user_id === callerId
      ? t('matches.results.you')
      : (shortName(player.display_name) ?? t('matches.results.unknownPlayer'));
  const pair = (proposal: ResultProposal, side: ResultSide) =>
    t('matches.results.groups.pair', {
      first: name(proposal.teams[side][0]),
      second: name(proposal.teams[side][1])
    });

  const row = (number: number) => {
    const proposal = byGroup.get(number);
    const address = {
      to: '/matches/$eventId',
      params: { eventId: event.event_id },
      hash: `result-group-${number}`,
      search: {
        result_group: number,
        ...(proposal && {
          result_proposal: proposal.proposal_id,
          result_version: proposal.version
        })
      }
    } as const;
    if (!proposal)
      return (
        <ResultRow
          key={number}
          number={number}
          title={t('matches.results.group', { number })}
          meta={t('matches.results.groups.noResult')}
          render={<Link {...address} />}
        />
      );
    const phase = phaseOf(proposal);
    const outcome = resultOutcome(proposal.teams, proposal.sets, callerId);
    const won = phase === 'confirmed' && outcome.code === 'win';
    const side: ResultSide = outcome.code === 'win' ? outcome.winner : 'team_a';
    const other: ResultSide = side === 'team_a' ? 'team_b' : 'team_a';
    const [tone, numberTone] = STATUS[phase];
    return (
      <ResultRow
        key={number}
        number={number}
        numberTone={numberTone}
        title={pair(proposal, side)}
        meta={t(`matches.results.groups.${won ? 'beat' : 'versus'}`, {
          pair: pair(proposal, other)
        })}
        sets={scoreText(proposal.sets, side).split(', ')}
        status={{
          label: t(
            `matches.results.pill.${phase === 'ranked_blocked' ? 'pending' : phase}` as const
          ),
          tone
        }}
        render={
          phase === 'confirmed' ? (
            <Link
              to="/matches/$eventId/groups/$groupId"
              params={{ eventId: event.event_id, groupId: proposal.proposal_id }}
            />
          ) : (
            <Link {...address} />
          )
        }
      />
    );
  };

  // `card` is the result of the group on top; without one, that group has no result yet.
  const mainGroup = (number: number, card: ReactNode) => (
    <div
      key={byGroup.get(number)?.proposal_id ?? number}
      id={`result-group-${number}`}
      tabIndex={-1}
      {...stylex.props(controlStyles.focusRing, review.groupTarget)}
    >
      {card ?? (
        <div {...stylex.props(screen.section, review.groupBlocks)}>
          <FactList
            facts={[
              {
                key: 'none',
                icon: 'hourglass',
                title: t('matches.results.group', { number }),
                meta: t('matches.results.groups.noResult')
              }
            ]}
          />
          {awaiting && canRecord && <AwaitingReadNote />}
          {canRecord && (
            <ButtonLink
              disabled={awaiting}
              to="/matches/$eventId/record"
              params={{ eventId: event.event_id }}
              search={{ correctionProposalId: undefined, groupNumber: number }}
            >
              {t('matches.results.title')}
            </ButtonLink>
          )}
        </div>
      )}
    </div>
  );

  // The group that waits for the viewer, their own, leads the list when another one is on top.
  const listed = groups
    .filter((number) => number !== main)
    .toSorted((a, b) => Number(b === own) - Number(a === own));

  const page = (card?: ReactNode) => (
    <main
      data-result-route="lifecycle"
      data-route-chrome="navigation"
      {...stylex.props(stylex.defaultMarker(), screen.page)}
    >
      <TopBar
        titleAs="p"
        title={t('matches.results.groups.title')}
        back={{ to: '/matches', label: t('matches.back') }}
      />
      <div {...stylex.props(screen.content)}>
        {notice}
        <PageHeading
          title={
            confirmed === total
              ? t('matches.results.groups.allConfirmed', { total })
              : t('matches.results.groups.progress', { confirmed, total })
          }
          body={intro}
        />
        {corrections?.amendmentsError && (
          // Without the decisions a voided result cannot be told from a disputed one.
          <Notice tone="error" role="alert">
            {t('matches.corrections.unavailable')}
          </Notice>
        )}
        {main !== undefined && mainGroup(main, card)}
        <section aria-labelledby={listId} {...stylex.props(screen.section)}>
          <SectionHeader
            title={t(`matches.results.groups.${main === undefined ? 'list' : 'others'}`)}
            level={2}
            id={listId}
          />
          <ListCard aria-labelledby={listId}>{listed.map(row)}</ListCard>
        </section>
        {corrections && corrections.amendments.length > 0 && (
          <MatchResultCorrections
            event={event}
            proposals={proposals}
            corrections={{ ...corrections, amendmentsError: false }}
            withoutRequests
            onRefresh={onRefresh}
          />
        )}
        <Disclosure title={t('matches.results.matchDetails')}>
          {details}
          {event.event_type === 'competitive' && confirmed > 0 && (
            <MatchResultRatingChanges
              key={confirmed}
              eventId={event.event_id}
              revision={Math.max(
                0,
                ...(corrections?.amendments.map((item) => item.repair?.committed_revision ?? 0) ??
                  [])
              )}
            />
          )}
        </Disclosure>
      </div>
      <div ref={setActionBarSlot} {...stylex.props(shell.barSlot)} />
    </main>
  );

  const proposal = main === undefined ? undefined : byGroup.get(main);
  if (!proposal) return page();
  // Answering it ends on the same screen as a single result, which leads back to these groups.
  return (
    <MatchResultReview
      key={proposal.proposal_id}
      eventId={event.event_id}
      event={event}
      proposal={proposal}
      timezone={event.timezone}
      asOf={event.as_of}
      actionSlot={actionBarSlot}
      reportLink
      callerId={callerId}
      disputes={corrections}
      onRefresh={onRefresh}
      screen={{
        event,
        isAdmin: corrections?.isAdmin === true,
        details: null,
        page,
        onlyAnswers: true
      }}
    />
  );
}
