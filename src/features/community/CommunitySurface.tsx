import * as stylex from '@stylexjs/stylex';
import { Link, useLocation, useParams, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { controlStyles } from '../../components/ui/control.styles';
import { Notice } from '../../components/ui/Notice/Notice';
import { useRouteRefresh } from '../../lib/use-route-refresh';
import { Icon } from '../../components/ui/Icon/Icon';
import { IconButtonLink } from '../../components/ui/IconButton/IconButtonLink';
import { ActivitySection } from '../home/HomeSections';
import { LeagueEntries } from '../leagues/LeagueEntries';
import { ProfileError } from '../player/ProfileStates';
import { CommunityAdminEntries } from './CommunityAdmin';
import { CommunityHead } from './CommunityHead';
import { CommunityInbox } from './CommunityInbox';
import { CommunityRanking } from './CommunityRanking';
import { SwitchingContent } from './CommunitySwitcherSheet';
import { useCommunitySwitch } from './use-community-switch';
import { InvitationDiscoverability } from './InvitationDiscoverability';
import { communityStyles as s } from './community-surface.styles';
import type { CommunitySurfaceData, CommunityView, RankingKind } from './community-surface';

type OverviewData = Extract<CommunitySurfaceData, { view: 'overview' }>;

export function CommunitySurfaceError({ error }: { error: unknown }) {
  const href = useLocation({ select: (location) => location.href });
  return <ProfileError error={error} next={encodeURIComponent(href)} />;
}

function CommunityOverview({ data }: { data: OverviewData }) {
  const { t, i18n } = useTranslation();
  const communityId = data.status === 'ready' ? data.selected.id : null;
  const visibility = data.overview?.visibility ?? data.adminContext?.visibility;
  const city = data.overview?.city_label ?? data.adminContext?.city_label;
  const count = data.overview?.member_count;
  const formatter = new Intl.NumberFormat(i18n.language);
  const events =
    data.matches.status === 'ok'
      ? [data.matches.value.next, ...(data.matches.value.available ?? [])]
          .filter((event) => event !== null)
          .filter(
            (event, index, all) =>
              all.findIndex((other) => other.event_id === event.event_id) === index
          )
          .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
      : [];
  // A failed open-matches read leaves the list incomplete, never empty.
  const matchesFailed =
    data.matches.status === 'error' ||
    (data.matches.status === 'ok' && data.matches.value.available === null);
  return (
    <>
      {communityId ? (
        <>
          <Card data-community-summary xstyle={s.card}>
            <div {...stylex.props(s.inline)}>
              <span {...stylex.props(s.chip)}>
                {visibility
                  ? t(`communitySurface.${visibility}`)
                  : t('communitySurface.visibilityUnavailable')}
              </span>
              {city && <span {...stylex.props(s.chip)}>{city}</span>}
            </div>
            <dl {...stylex.props(s.metrics)}>
              <div {...stylex.props(s.metricItem)}>
                <dt {...stylex.props(s.body)}>{t('communitySurface.members')}</dt>
                <dd {...stylex.props(s.metric)}>
                  {count === undefined
                    ? t('communitySurface.unavailable')
                    : formatter.format(count)}
                </dd>
              </div>
              <div {...stylex.props(s.metricItem)}>
                <dt {...stylex.props(s.body)}>{t('communitySurface.activeWeek')}</dt>
                <dd {...stylex.props(s.metric)}>{t('communitySurface.unavailable')}</dd>
              </div>
            </dl>
            <div {...stylex.props(s.inline, s.summaryActions)}>
              <ButtonLink
                to="/matches/create"
                search={{ communityId }}
                size="md"
                leadingIcon={<Icon name="plus" />}
                xstyle={s.summaryAction}
              >
                {t('matches.create')}
              </ButtonLink>
              {data.adminContext?.visibility === 'private' && (
                <ButtonLink
                  to="/community/$communityId/admin/members"
                  params={{ communityId }}
                  variant="secondary"
                  size="md"
                  xstyle={s.summaryAction}
                >
                  {t('communitySurface.invite')}
                </ButtonLink>
              )}
            </div>
          </Card>
          {data.joinRequests.status === 'ok' ? (
            <Notice
              tone={data.joinRequests.total > 0 ? 'warning' : 'neutral'}
              render={
                <Link
                  to="/community/$communityId/admin/requests"
                  params={{ communityId }}
                  {...stylex.props(controlStyles.focusRing)}
                />
              }
              xstyle={s.noticeLink}
            >
              {data.joinRequests.total === 0
                ? t('communitySurface.joinRequestsNone')
                : t('communitySurface.joinRequests', { count: data.joinRequests.total })}
            </Notice>
          ) : (
            <Notice tone="neutral">{t('communitySurface.joinCountUnavailable')}</Notice>
          )}
          <section aria-labelledby="community-upcoming" {...stylex.props(s.stack)}>
            <h2 id="community-upcoming" {...stylex.props(s.heading)}>
              {t('communitySurface.upcoming')}
            </h2>
            {matchesFailed && (
              <p role="alert" {...stylex.props(s.body)}>
                {t('home.sectionError')}
              </p>
            )}
            {events.length ? (
              <ul {...stylex.props(s.matchList)}>
                {events.map((event) => (
                  <li key={event.event_id} {...stylex.props(s.matchItem)}>
                    <Link
                      to="/matches/$eventId"
                      params={{ eventId: event.event_id }}
                      {...stylex.props(s.match)}
                    >
                      <time dateTime={event.starts_at} {...stylex.props(s.when)}>
                        <span {...stylex.props(s.whenTime)}>
                          {new Intl.DateTimeFormat(i18n.language, {
                            timeStyle: 'short',
                            timeZone: event.timezone
                          }).format(new Date(event.starts_at))}
                        </span>
                        <span {...stylex.props(s.whenDay)}>
                          {new Intl.DateTimeFormat(i18n.language, {
                            weekday: 'short',
                            day: 'numeric',
                            timeZone: event.timezone
                          }).format(new Date(event.starts_at))}
                        </span>
                      </time>
                      <span {...stylex.props(s.matchText)}>
                        <span {...stylex.props(s.matchVenue)}>{event.venue_name}</span>
                        <small {...stylex.props(s.body)}>
                          {t('home.nextMatch.playing', { count: event.playing_count })}
                        </small>
                      </span>
                      <span aria-hidden="true" {...stylex.props(s.chevron)}>
                        <Icon name="chevron-right" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : data.matches.status === 'error' ? null : (
              <p {...stylex.props(s.body)}>
                {t(
                  data.matches.status === 'unavailable'
                    ? 'home.sectionUnavailable'
                    : 'communitySurface.noUpcoming'
                )}
              </p>
            )}
          </section>
        </>
      ) : (
        <Card xstyle={s.card}>
          <h2 {...stylex.props(s.heading)}>{t('home.noCommunity.title')}</h2>
          <p {...stylex.props(s.body)}>{t('home.noCommunity.description')}</p>
          <TextLink to="/onboarding/community">{t('home.noCommunity.action')}</TextLink>
        </Card>
      )}
      <div data-community-entries {...stylex.props(s.stack)}>
        <CommunityAdminEntries communities={data.adminCommunities} />
        <LeagueEntries communities={data.leagueCommunities} />
        <CommunityInbox initialItems={data.inbox.items} loadError={data.inbox.error} />
        <InvitationDiscoverability />
      </div>
      <ActivitySection section={data.activity} />
    </>
  );
}

export function CommunitySurface({
  data,
  view,
  ranking = 'skill'
}: {
  data: CommunitySurfaceData;
  view: CommunityView;
  ranking?: RankingKind;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const switching = useCommunitySwitch().pending !== null;
  const communityId = data.status === 'ready' ? data.selected.id : null;
  const admin =
    'adminCommunities' in data && data.adminCommunities.some(({ id }) => id === communityId);
  useRouteRefresh({ scope: `community:${communityId ?? 'none'}:${view}` });

  return (
    <main data-community-view={view} data-route-chrome="navigation" {...stylex.props(s.page)}>
      <CommunityHead
        view={view}
        communityId={communityId}
        name={data.status === 'ready' ? data.selected.name : undefined}
        communities={'communities' in data ? data.communities : undefined}
        myCommunities={'my_communities' in data ? data.my_communities : null}
        unread={data.unread}
        by={ranking === 'league' ? 'league' : undefined}
        action={
          // Only the overview has the gear; the frames of the other tabs have none.
          view === 'overview' &&
          communityId !== null &&
          admin && (
            <IconButtonLink
              to="/community/$communityId/admin/settings"
              params={{ communityId }}
              label={t('communitySurface.settings')}
              icon={<Icon name="settings" />}
              size="sm"
            />
          )
        }
      />
      <SwitchingContent switching={switching}>
        {'view' in data && data.view === 'ranking' ? (
          <CommunityRanking data={data} kind={ranking} />
        ) : (
          <div {...stylex.props(s.content)}>
            {data.status === 'error' && (
              <Card xstyle={s.card}>
                <p role="alert" {...stylex.props(s.body)}>
                  {t('home.communitiesError')}
                </p>
                <Button variant="secondary" onClick={() => void router.invalidate()}>
                  {t('home.retry')}
                </Button>
              </Card>
            )}
            {data.status === 'denied' && (
              <Card xstyle={s.card}>
                <p {...stylex.props(s.body)}>{t('home.ranking.notMember')}</p>
                <TextLink to="/community">{t('communitySurface.overview')}</TextLink>
              </Card>
            )}
            {'view' in data && data.view === 'overview' && <CommunityOverview data={data} />}
          </div>
        )}
      </SwitchingContent>
    </main>
  );
}

/** While a tab loads the head and its tabs stay; only the content waits. */
export function CommunityPending({ view }: { view: CommunityView }) {
  const { t } = useTranslation();
  const { communityId = null } = useParams({ strict: false });
  return (
    <main data-community-view={view} data-route-chrome="navigation" {...stylex.props(s.page)}>
      <CommunityHead view={view} communityId={communityId} unread={null} />
      <output {...stylex.props(s.content, s.body)}>{t('profile.loading')}</output>
    </main>
  );
}
