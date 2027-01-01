import type { ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Notice } from '../../components/ui/Notice/Notice';
import { AboutLeague } from './AboutLeague';
import type { LeagueDetailResult, LeagueDto } from './league-contracts';
import { LeaguePageFrame } from './LeaguePageFrame';
import type { LeagueFeedback } from './use-league-commands';

/** Frames F3a-c: when it starts and, when it waits, why. */
export function LeagueUpcomingPage({
  data,
  league,
  asOf,
  action,
  headingRef,
  feedback
}: {
  data: LeagueDetailResult;
  league: LeagueDto;
  asOf: string;
  action?: ReactNode;
  headingRef: Ref<HTMLHeadingElement>;
  feedback: LeagueFeedback;
}) {
  const { t, i18n } = useTranslation();
  // With the year: a League that has not started may be far away.
  const day = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
  const dayOf = (date: string) => day.format(new Date(`${date}T00:00:00Z`));
  const start = dayOf(league.start_date);
  return (
    <LeaguePageFrame
      data={data}
      name={league.name}
      action={action}
      heading={league.name}
      body={
        league.end_date
          ? t('leagues.page.upcomingPeriod', {
              start,
              end: dayOf(league.end_date)
            })
          : t('leagues.page.upcomingOpen', { start })
      }
      headingRef={headingRef}
      feedback={feedback}
    >
      {league.blocked_reason && (
        <Notice tone={league.blocked_reason === 'active_league_exists' ? 'warning' : 'neutral'}>
          {t(`leagues.blocked.${league.blocked_reason}`)}
        </Notice>
      )}
      <EmptyState
        icon="calendar-days"
        title={t('leagues.page.notStartedTitle')}
        body={t('leagues.page.notStartedBody')}
      />
      <AboutLeague league={league} community={data.community} asOf={asOf} />
    </LeaguePageFrame>
  );
}
