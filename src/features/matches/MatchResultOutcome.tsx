import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FactList, type Fact } from '../../components/ui/FactList/FactList';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { formatLevel, formatLevelDelta } from '../player/rating-format';
import { useMatchRatingChanges } from '../player/use-match-rating-changes';
import type { MatchEventDetail } from './match-contracts';
import type { ResultProposal } from './match-result-model';
import { resultScreenStyles as s } from './match-result-screen.styles';
import { useNothingCountsFact } from './MatchResultSent';
import {
  approvedAt,
  formatResultMoment,
  levelChange,
  pendingStakes,
  resultMeaning
} from './result-rules';
import { resultLeagueFact } from './ResultMeaning';

/**
 * Frames DsXAh and pSEXy: what the viewer's yes did. Confirmed: who approved, the league and the
 * official level. Otherwise the other pair still has to answer.
 */
export function MatchResultOutcome({
  event,
  proposal,
  callerId,
  confirmed,
  justApproved,
  blocked,
  children
}: {
  event: MatchEventDetail;
  proposal: ResultProposal;
  callerId: string | null;
  /** The server says the result is confirmed. */
  confirmed: boolean;
  /** Reached by the tap, not on a later visit: the heading takes focus. */
  justApproved: boolean;
  /** It cannot become official, so it will not confirm itself. */
  blocked: boolean;
  /** The score and any notice. */
  children: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const nothingCounts = useNothingCountsFact(pendingStakes(event, proposal.sets));
  useEffect(() => {
    if (justApproved) heading.current?.focus();
  }, [justApproved]);
  const rated = confirmed && proposal.rating_effective;
  // Read again with every page refresh until the official level arrives.
  const { load } = useMatchRatingChanges(event.event_id, {
    refreshKey: rated ? event.as_of : null
  });
  const own =
    load.status === 'ready'
      ? load.value.groups
          .find((group) => group.game_group_number === proposal.group_number)
          ?.players.find((player) => player.user_id === callerId)
      : undefined;
  const approved = approvedAt(proposal, callerId) ?? proposal.confirmation?.confirmed_at;
  const facts: Fact[] = [
    {
      key: 'approved',
      icon: 'check',
      tone: 'green',
      title: t('matches.results.approved.youApproved'),
      meta: approved && formatResultMoment(approved, i18n.language, event.timezone)
    }
  ];
  if (confirmed) {
    const league = resultLeagueFact(
      t,
      resultMeaning({ match: event, teams: proposal.teams, sets: proposal.sets, callerId })
    );
    if (league) facts.push(league);
    if (rated) {
      const change = own && levelChange(own.applied_delta);
      facts.push(
        own && change
          ? {
              key: 'level',
              icon:
                change.code === 'up'
                  ? 'trending-up'
                  : change.code === 'down'
                    ? 'trending-down'
                    : 'equal',
              title: t('matches.results.approved.levelNow', {
                level: formatLevel(own.after_display_level, i18n.language)
              }),
              meta: formatLevelDelta(change.delta, i18n.language, t('notifications.level.noChange'))
            }
          : { key: 'level', icon: 'trending-up', title: t('matches.results.approved.levelSoon') }
      );
    }
  } else {
    if (!blocked)
      facts.push({
        key: 'confirms',
        icon: 'hourglass',
        tone: 'amber',
        title: t('matches.results.clock.confirmsItself', {
          moment: formatResultMoment(proposal.review_deadline_at, i18n.language, event.timezone, {
            short: true
          })
        }),
        meta: t('matches.results.clock.unlessDisputed')
      });
    facts.push(nothingCounts);
  }
  const state = confirmed ? 'confirmed' : 'pending';
  return (
    <>
      <PageHeading
        headingRef={heading}
        title={t(`matches.results.approved.${state}Heading`)}
        body={t(`matches.results.approved.${state}Intro`)}
      />
      {children}
      <section aria-labelledby={headingId} {...stylex.props(s.section)}>
        <SectionHeader
          title={t(
            confirmed ? 'matches.results.approved.whatChanged' : 'matches.results.sent.untilThen'
          )}
          level={2}
          id={headingId}
        />
        <FactList aria-labelledby={headingId} facts={facts} />
      </section>
    </>
  );
}
