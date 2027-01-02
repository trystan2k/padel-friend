import * as stylex from '@stylexjs/stylex';
import { Link, useParams, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Icon, type IconName } from '../../components/ui/Icon/Icon';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { useLoadMore } from '../../lib/use-load-more';
import { useRouteRefresh } from '../../lib/use-route-refresh';
import { CommunityHead } from '../community/CommunityHead';
import { SwitchingContent } from '../community/CommunitySwitcherSheet';
import type { MyCommunity } from '../community/my-communities';
import { useCommunitySwitch } from '../community/use-community-switch';
import { communityStyles } from '../community/community-surface.styles';
import type { LeagueDto, LeagueListResult, LeagueStatus } from './league-contracts';
import { todayInZone } from './league-form';
import { leagueHeadline } from './league-headline';
import { useHeadline, useSeason, useSeasonDays } from './league-hero-text';
import { leagueIndex as c } from './league-index.styles';
import { listMoreLeagues } from './league.functions';
import type { LeaguesTabData } from './leagues-tab';
import { SeasonHero } from './SeasonHero';

const STATUSES: readonly LeagueStatus[] = ['active', 'upcoming', 'closed'];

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

/** Every League in the order the page renders them (what keyboard users tab through). */
const displayOrder = (leagues: readonly LeagueDto[]) =>
  STATUSES.flatMap((status) => sectionItems(leagues, status));

function ActiveLeague({ league, data }: { league: LeagueDto; data: LeaguesTabData }) {
  const { t } = useTranslation();
  const seasonOf = useSeason();
  const headlineOf = useHeadline();
  const { standings, viewerId, viewer } = data;
  // Without the table or the reader there is no place to show.
  const table = standings?.league_id === league.id && viewerId !== null ? standings : null;
  const place =
    table &&
    headlineOf(
      leagueHeadline({
        entries: table.entries,
        userId: viewerId!,
        nextMatch: viewer?.next_match ?? null
      }),
      table.entries.find((entry) => entry.user_id === viewerId)?.position,
      table.entries.length
    );
  return (
    <SeasonHero
      name={league.name}
      badge={
        <StatusBadge tone="positive" icon="circle-dot">
          {t('leagues.status.active')}
        </StatusBadge>
      }
      {...place}
      season={seasonOf(league, new Date(data.asOf))}
      action={
        <ButtonLink
          id={leagueLinkId(league.id)}
          to="/community/$communityId/leagues/$leagueId"
          params={{ communityId: league.community_id, leagueId: league.id }}
          variant="secondary"
          size="md"
        >
          {t('leagues.list.openStandings')}
        </ButtonLink>
      }
    />
  );
}

function LeagueSection({
  id,
  title,
  icon,
  leagues,
  metaOf
}: {
  id: string;
  title: string;
  icon: IconName;
  leagues: readonly LeagueDto[];
  metaOf: (league: LeagueDto) => ReactNode;
}) {
  if (leagues.length === 0) return null;
  return (
    <section aria-labelledby={id} {...stylex.props(c.section)}>
      <SectionHeader level={2} id={id} title={title} />
      <ListCard aria-labelledby={id}>
        {leagues.map((league) => (
          <ListRow
            key={league.id}
            icon={icon}
            title={league.name}
            meta={metaOf(league)}
            render={
              <Link
                id={leagueLinkId(league.id)}
                to="/community/$communityId/leagues/$leagueId"
                params={{ communityId: league.community_id, leagueId: league.id }}
              />
            }
          />
        ))}
      </ListCard>
    </section>
  );
}

export function LeagueListPage({ data }: { data: LeaguesTabData }) {
  const { t } = useTranslation();
  const daysOf = useSeasonDays();
  const { list } = data;
  const { community } = list;
  const {
    items: leagues,
    last,
    loading: loadingMore,
    failed: moreFailed,
    showMore,
    statusRef,
    buttonRef: moreButtonRef
  } = useLoadMore({
    base: list,
    itemsOf: (page: LeagueListResult) => page.leagues,
    idOf: (league) => league.id,
    nextPage: ({ truncated, next_cursor: cursor }) =>
      truncated && cursor
        ? () => listMoreLeagues({ data: { community_id: community.id, cursor } })
        : null,
    order: displayOrder,
    linkId: leagueLinkId
  });
  useRouteRefresh({ scope: `community:${community.id}:leagues` });
  const { truncated } = last;
  // The list is a snapshot of the instant it was loaded: its total is the first page's. A League
  // created since sorts ahead of every cursor, so a later page's own total would overstate it.
  const total = list.total;
  const active = leagues.find((league) => league.status === 'active');
  const places = new Map(data.positions.map((place) => [place.league_id, place.position]));

  /** "6 Jan – 30 Mar", or the start alone without an end date. */
  const periodOf = (league: LeagueDto, end: string | null) => {
    const today = todayInZone(league.timezone, new Date(data.asOf));
    const [start = '', until] = daysOf(today, league.start_date, ...(end ? [end] : []));
    return until
      ? t('leagues.list.period', { start, end: until })
      : t('leagues.list.starts', { date: start });
  };
  const upcomingMeta = (league: LeagueDto) => (
    <>
      {periodOf(league, league.end_date)}
      {league.blocked_reason && (
        <span {...stylex.props(c.blocked)}>{t(`leagues.blocked.${league.blocked_reason}`)}</span>
      )}
    </>
  );
  const finishedMeta = (league: LeagueDto) => {
    // Without an end date the season ended on the day it was closed.
    const closedOn = league.closed_at
      ? todayInZone(league.timezone, new Date(league.closed_at))
      : null;
    const period = periodOf(league, league.end_date ?? closedOn);
    const position = places.get(league.id);
    return position === undefined
      ? period
      : t('leagues.list.finishedMeta', {
          period,
          place: t('leagues.list.finishedPlace', { count: position, ordinal: true })
        });
  };

  const createLink = (variant: 'primary' | 'secondary') => (
    <ButtonLink
      to="/community/$communityId/leagues/create"
      params={{ communityId: community.id }}
      variant={variant}
      size="md"
      {...(variant === 'secondary' && { leadingIcon: <Icon name="plus" /> })}
    >
      {t('leagues.list.create')}
    </ButtonLink>
  );

  return (
    <LeaguesTabFrame
      communityId={community.id}
      name={community.name}
      communities={data.communities ?? []}
      myCommunities={data.my_communities}
      unread={data.unread}
    >
      {leagues.length === 0 ? (
        <EmptyState
          icon="trophy"
          title={t('leagues.list.emptyTitle')}
          body={t(community.can_create ? 'leagues.list.emptyBody' : 'leagues.list.emptyAdmin')}
          actions={community.can_create && createLink('primary')}
        />
      ) : (
        <>
          {active && <ActiveLeague league={active} data={data} />}
          <LeagueSection
            id="leagues-upcoming"
            title={t('leagues.list.upNext')}
            icon="calendar-days"
            leagues={sectionItems(leagues, 'upcoming')}
            metaOf={upcomingMeta}
          />
          <LeagueSection
            id="leagues-closed"
            title={t('leagues.list.finished')}
            icon="trophy"
            leagues={sectionItems(leagues, 'closed')}
            metaOf={finishedMeta}
          />
          {/* The partial-list status stays through the final page so completion is announced. */}
          {list.truncated && (
            <>
              <output ref={statusRef} tabIndex={-1} {...stylex.props(c.text)}>
                {loadingMore
                  ? t('leagues.list.loading')
                  : truncated
                    ? t('leagues.list.truncated', { shown: leagues.length, total })
                    : t('leagues.list.complete', { total })}
              </output>
              {moreFailed && (
                <p role="alert" {...stylex.props(c.error)}>
                  {t('leagues.list.moreError')}
                </p>
              )}
              {truncated && (
                <Button
                  ref={moreButtonRef}
                  variant="secondary"
                  size="md"
                  disabled={loadingMore}
                  focusableWhenDisabled
                  onClick={() => void showMore()}
                >
                  {t('leagues.list.more')}
                </Button>
              )}
            </>
          )}
          {community.can_create ? (
            createLink('secondary')
          ) : (
            <p {...stylex.props(c.text)}>{t('leagues.list.creationDisabled')}</p>
          )}
        </>
      )}
    </LeaguesTabFrame>
  );
}

/** The Community head with its Leagues tab, over the page, its loading and its failure. */
function LeaguesTabFrame({
  communityId,
  name,
  communities,
  myCommunities,
  unread,
  children
}: {
  communityId: string | null;
  name?: string;
  communities?: readonly { id: string; name: string }[];
  myCommunities?: readonly MyCommunity[] | null;
  unread: number | null;
  children: ReactNode;
}) {
  const switching = useCommunitySwitch().pending !== null;
  return (
    <main data-route-chrome="navigation" {...stylex.props(communityStyles.page)}>
      <CommunityHead
        view="leagues"
        communityId={communityId}
        name={name}
        communities={communities}
        myCommunities={myCommunities}
        unread={unread}
      />
      <SwitchingContent switching={switching}>
        <div {...stylex.props(c.content)}>{children}</div>
      </SwitchingContent>
    </main>
  );
}

export function LeaguesTabPending() {
  const { t } = useTranslation();
  const { communityId = null } = useParams({ strict: false });
  return (
    <LeaguesTabFrame communityId={communityId} unread={null}>
      <output {...stylex.props(c.text)}>{t('leagues.loading')}</output>
    </LeaguesTabFrame>
  );
}

export function LeaguesTabError({ reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const { communityId = null } = useParams({ strict: false });
  return (
    <LeaguesTabFrame communityId={communityId} unread={null}>
      <LoadError
        title={t('leagues.errorTitle')}
        body={t('leagues.errors.LEAGUE_UNAVAILABLE')}
        onRetry={async () => {
          await router.invalidate();
          reset();
        }}
      />
    </LeaguesTabFrame>
  );
}
