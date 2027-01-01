import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Icon } from '../../components/ui/Icon/Icon';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { Card } from '../../components/ui/Card/Card';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { useLoadMore } from '../../lib/use-load-more';
import type { LeagueDto, LeagueListResult, LeagueStatus } from './league-contracts';
import { leagueIndex as c } from './league-index.styles';
import { LeagueStatusBadge, useLeaguePeriodText } from './LeagueSummary';
import { listMoreLeagues } from './league.functions';
import { styles } from './league.styles';

const SECTIONS: readonly LeagueStatus[] = ['active', 'upcoming', 'closed'];

const leagueLinkId = (id: string) => `league-link-${id}`;

/** Presentation order inside a section; the database order is only a stable pagination key. */
function sectionOrder(status: LeagueStatus) {
  if (status === 'upcoming')
    return (left: LeagueDto, right: LeagueDto) => left.start_at.localeCompare(right.start_at);
  if (status === 'closed')
    return (left: LeagueDto, right: LeagueDto) =>
      (right.closed_at ?? '').localeCompare(left.closed_at ?? '');
  return () => 0;
}

function sectionItems(leagues: readonly LeagueDto[], status: LeagueStatus): LeagueDto[] {
  return leagues.filter((league) => league.status === status).sort(sectionOrder(status));
}

/** Every League in the order the sections render them (what keyboard users tab through). */
const displayOrder = (leagues: readonly LeagueDto[]) =>
  SECTIONS.flatMap((status) => sectionItems(leagues, status));

function LeagueListItem({ league }: { league: LeagueDto }) {
  const { t } = useTranslation();
  const period = useLeaguePeriodText(league);
  return (
    <li>
      <Link
        to="/community/$communityId/leagues/$leagueId"
        params={{ communityId: league.community_id, leagueId: league.id }}
        id={leagueLinkId(league.id)}
        {...stylex.props(c.card)}
      >
        <span {...stylex.props(c.cardHeader)}>
          <span {...stylex.props(c.name)}>{league.name}</span>
          <LeagueStatusBadge
            status={league.status}
            xstyle={c.chip}
            dot={league.status === 'active'}
          />
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            {...stylex.props(c.chevron)}
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
        </span>
        <span {...stylex.props(c.period)}>{period}</span>
        {league.blocked_reason && (
          <span {...stylex.props(c.blocked)}>{t(`leagues.blocked.${league.blocked_reason}`)}</span>
        )}
      </Link>
    </li>
  );
}

export function LeagueListPage({ data }: { data: LeagueListResult }) {
  const { t } = useTranslation();
  const { community } = data;
  const {
    items: leagues,
    last,
    loading: loadingMore,
    failed: moreFailed,
    showMore,
    statusRef,
    buttonRef: moreButtonRef
  } = useLoadMore({
    base: data,
    itemsOf: (page: LeagueListResult) => page.leagues,
    idOf: (league) => league.id,
    nextPage: ({ truncated, next_cursor: cursor }) =>
      truncated && cursor
        ? () => listMoreLeagues({ data: { community_id: community.id, cursor } })
        : null,
    order: displayOrder,
    linkId: leagueLinkId
  });
  const { truncated } = last;
  // The list is a snapshot of the instant it was loaded: its total is the first page's. A League
  // created since sorts ahead of every cursor, so a later page's own total would overstate it.
  const total = data.total;
  // The partial-list status stays through the final page so completion is announced.
  const partialListing = data.truncated;
  return (
    <main data-route-chrome="navigation" {...stylex.props(c.page)}>
      <TopBar
        xstyle={c.topBar}
        titleAs="p"
        title={t('leagues.list.navTitle')}
        back={{
          to: '/community/$communityId',
          params: { communityId: community.id },
          label: t('leagues.list.backToCommunity')
        }}
      />
      <div {...stylex.props(c.heading)}>
        <h1 {...stylex.props(c.title)}>{t('leagues.title')}</h1>
        <p {...stylex.props(c.context)}>{community.name}</p>
      </div>
      <div {...stylex.props(styles.content)}>
        {community.can_create ? (
          <ButtonLink
            to="/community/$communityId/leagues/create"
            params={{ communityId: community.id }}
            leadingIcon={<Icon name="plus" />}
          >
            {t('leagues.list.create')}
          </ButtonLink>
        ) : (
          <p {...stylex.props(styles.guidance)}>{t('leagues.list.creationDisabled')}</p>
        )}
        <TextLink
          to="/community/$communityId/statistics"
          params={{ communityId: community.id }}
          xstyle={styles.textLink}
        >
          {t('statistics.community.open')}
        </TextLink>
        {leagues.length > 0 && !leagues.some((league) => league.status === 'active') && (
          <Card xstyle={styles.card}>
            <p {...stylex.props(styles.strongText)}>{t('leagues.standings.empty.noActive')}</p>
            <p {...stylex.props(styles.muted)}>{t('leagues.standings.empty.noActiveBody')}</p>
          </Card>
        )}
        {leagues.length === 0 ? (
          <Card xstyle={styles.card}>
            <p {...stylex.props(styles.strongText)}>{t('leagues.list.empty')}</p>
            <p {...stylex.props(styles.muted)}>{t('leagues.list.emptyHint')}</p>
          </Card>
        ) : (
          SECTIONS.map((status) => {
            const items = sectionItems(leagues, status);
            if (items.length === 0) return null;
            return (
              <section
                key={status}
                aria-labelledby={`leagues-${status}`}
                {...stylex.props(c.section)}
              >
                <h2 id={`leagues-${status}`} {...stylex.props(c.sectionTitle)}>
                  {t(`leagues.list.sections.${status}`)}
                </h2>
                <ul {...stylex.props(c.list)}>
                  {items.map((league) => (
                    <LeagueListItem key={league.id} league={league} />
                  ))}
                </ul>
              </section>
            );
          })
        )}
        {partialListing && (
          <>
            <output ref={statusRef} tabIndex={-1} {...stylex.props(styles.guidance)}>
              {loadingMore
                ? t('leagues.list.loading')
                : truncated
                  ? t('leagues.list.truncated', { shown: leagues.length, total })
                  : t('leagues.list.complete', { total })}
            </output>
            {moreFailed && (
              <p role="alert" {...stylex.props(styles.errorText)}>
                {t('leagues.list.moreError')}
              </p>
            )}
            {truncated && (
              <Button
                ref={moreButtonRef}
                variant="secondary"
                disabled={loadingMore}
                focusableWhenDisabled
                onClick={() => void showMore()}
              >
                {t('leagues.list.more')}
              </Button>
            )}
          </>
        )}
      </div>
    </main>
  );
}
