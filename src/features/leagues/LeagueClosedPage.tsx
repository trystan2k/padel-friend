import * as stylex from '@stylexjs/stylex';
import { useRouter } from '@tanstack/react-router';
import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type { LeagueDetailResult, LeagueDto, LeagueErrorCode } from './league-contracts';
import { formatLeagueInstant } from './league-form';
import type {
  LeagueStandingsAuditResult,
  LeagueStandingsResult,
  LeagueStandingsVersionsResult
} from './league-standings-contracts';
import { FormerParticipantNotice, LeagueCommandFeedback, useLeagueBack } from './LeaguePageParts';
import {
  LeagueStandings,
  LeagueStandingsRefreshing,
  LeagueStandingsUnavailable
} from './LeagueStandings';
import { LeagueStandingsHistory } from './LeagueStandingsHistory';
import { LeagueStatusBadge, useLeaguePeriodText } from './LeagueSummary';
import { styles } from './league.styles';
import type { LeagueFeedback } from './use-league-commands';

/** A closed League: its facts, the final standings and their published versions. */
export function LeagueClosedPage({
  data,
  league,
  standings,
  standingsError,
  versions,
  audit,
  auditFailed,
  viewerId,
  feedback,
  reloading,
  retrying,
  onRetry,
  headingRef
}: {
  data: LeagueDetailResult;
  league: LeagueDto;
  standings: LeagueStandingsResult | null;
  standingsError: LeagueErrorCode | null;
  versions: LeagueStandingsVersionsResult | null;
  audit: LeagueStandingsAuditResult | null;
  auditFailed: boolean;
  viewerId: string | null;
  feedback: LeagueFeedback;
  reloading: boolean;
  retrying: boolean;
  onRetry: () => void;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { community } = data;
  const former = data.access_mode === 'former_participant';
  const period = useLeaguePeriodText(league);
  const back = useLeagueBack(data);
  const selectVersion = (version: number | null) =>
    void router.navigate({
      to: '.',
      search: (previous: Record<string, unknown>) => ({
        ...previous,
        version: version ?? undefined
      })
    });

  return (
    <main data-route-chrome="navigation" {...stylex.props(styles.page)}>
      <TopBar
        xstyle={styles.barFrame}
        headingId="league-heading"
        headingRef={headingRef}
        title={league.name}
        back={back}
      />
      <p {...stylex.props(styles.context, styles.contextCenter)}>
        {t('leagues.communityContext', { community: community.name })}
      </p>

      <div {...stylex.props(styles.content)}>
        <LeagueCommandFeedback feedback={feedback} />
        {former && <FormerParticipantNotice />}

        <Card xstyle={styles.card}>
          <div {...stylex.props(styles.itemHeader)}>
            <LeagueStatusBadge status={league.status} />
            <span {...stylex.props(styles.muted)}>{period}</span>
          </div>
          {league.description && <p {...stylex.props(styles.text)}>{league.description}</p>}
          <dl {...stylex.props(styles.details)}>
            <dt {...stylex.props(styles.detailLabel)}>{t('leagues.detail.owner')}</dt>
            <dd {...stylex.props(styles.detailValue)}>
              {league.owner_name ?? t('leagues.detail.ownerUnknown')}
            </dd>
            <dt {...stylex.props(styles.detailLabel)}>{t('leagues.detail.timezone')}</dt>
            <dd {...stylex.props(styles.detailValue)}>{league.timezone}</dd>
            <dt {...stylex.props(styles.detailLabel)}>{t('leagues.detail.minimum')}</dt>
            <dd {...stylex.props(styles.detailValue)}>{league.minimum_matches_for_final_award}</dd>
            {league.closed_at && league.closed_reason && (
              <>
                <dt {...stylex.props(styles.detailLabel)}>{t('leagues.detail.closed')}</dt>
                <dd {...stylex.props(styles.detailValue)}>
                  {formatLeagueInstant(league.closed_at, i18n.language, league.timezone)} ·{' '}
                  {t(`leagues.detail.closedReason.${league.closed_reason}`)}
                </dd>
              </>
            )}
          </dl>
        </Card>

        {standings === null ? (
          <>
            <LeagueStandingsUnavailable
              message={t(`leagues.errors.${standingsError ?? 'LEAGUE_UNAVAILABLE'}`)}
              busy={retrying}
              onRetry={onRetry}
            />
            {(standingsError === 'LEAGUE_STANDINGS_VERSION_NOT_FOUND' ||
              standingsError === 'LEAGUE_STANDINGS_VERSION_INVALID') && (
              <Button variant="secondary" onClick={() => selectVersion(null)}>
                {t('leagues.history.viewLatest')}
              </Button>
            )}
          </>
        ) : standings.status !== league.status || standings.source !== 'final' ? (
          // A command moved the League but the standings still describe its previous state:
          // never show that table (nor label it final); reload until both agree.
          reloading ? (
            <LeagueStandingsRefreshing />
          ) : (
            <LeagueStandingsUnavailable
              message={t('leagues.errors.LEAGUE_UNAVAILABLE')}
              busy={retrying}
              onRetry={onRetry}
            />
          )
        ) : (
          <>
            <LeagueStandings standings={standings} viewerId={viewerId} />
            <LeagueStandingsHistory
              league={league}
              standings={standings}
              versions={versions}
              audit={audit}
              auditFailed={auditFailed}
              onSelect={selectVersion}
            />
          </>
        )}
        {!former && (
          <>
            <TextLink
              to="/community/$communityId/statistics"
              params={{ communityId: community.id }}
              search={{ leagueId: league.id }}
              xstyle={styles.textLink}
            >
              {t('statistics.community.open')}
            </TextLink>
            <TextLink
              to="/community/$communityId/leagues"
              params={{ communityId: community.id }}
              xstyle={styles.textLink}
            >
              {t('leagues.history.previousLeagues')}
            </TextLink>
          </>
        )}
      </div>
    </main>
  );
}
