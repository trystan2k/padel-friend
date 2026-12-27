import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '../../components/ui/AppHeader/AppHeader';
import { CommunitySwitcher } from '../../components/ui/CommunitySwitcher/CommunitySwitcher';
import { Notice } from '../../components/ui/Notice/Notice';
import { SegmentedNav } from '../../components/ui/SegmentedControl/SegmentedNav';
import { TabPageHead } from '../../components/ui/TabPageHead/TabPageHead';
import { NotificationBadge } from '../notifications/NotificationBadge';
import { AvailableMatches } from './AvailableMatches';
import type { MatchEntry, MatchesData } from './load-matches';
import { MatchList } from './MatchList';
import { matchListStyles as s } from './match-list.styles';
import { searchKey } from './matches-search';
import { useMatchesLocation } from './use-matches-location';

const TAB_PATHS = { available: '/matches', my: '/matches/my', past: '/matches/past' } as const;

/** The frame shared by the three tabs: header, title with community switcher, and page views. */
export function MatchesPage({
  entry,
  data,
  history
}: {
  entry: MatchEntry;
  data: MatchesData;
  history?: ReactNode;
}) {
  const { t } = useTranslation();
  const location = useMatchesLocation();
  const { chrome, list } = data;
  const communities = chrome?.communities ?? [];
  const busy = location.loading && searchKey(location.search) !== searchKey(list.requested);
  const selected = busy ? (location.search.community ?? null) : list.filters.community_id;
  const notices = (
    <>
      {(chrome === null || chrome.communities === null) && (
        <Notice tone="error" role="alert">
          {t('matches.communitiesError')}
        </Notice>
      )}
      {chrome?.unavailable && (
        <Notice tone="neutral" render={<output />}>
          {t('matches.communityUnavailable')}
        </Notice>
      )}
    </>
  );
  return (
    <main data-route-chrome="navigation" {...stylex.props(s.page)}>
      <AppHeader
        as="div"
        brand={t('publicHomepage.brand')}
        actions={<NotificationBadge count={chrome?.unread ?? null} size="sm" />}
      />
      <TabPageHead
        title={t('matches.title')}
        switcher={
          communities.length > 0 && (
            <CommunitySwitcher
              label={t('matches.switcherLabel')}
              communities={communities}
              value={selected}
              allItem={{ label: t('matches.allCommunities') }}
              onSelect={(community: string | null) =>
                location.setSearch({ ...location.search, community: community ?? undefined })
              }
            />
          )
        }
      >
        <SegmentedNav
          label={t('matches.navigationLabel')}
          items={(['available', 'my', 'past'] as const).map((tab) => ({
            key: tab,
            label: t(`matches.tabs.${tab}`),
            current: entry === tab,
            render: (
              <Link to={TAB_PATHS[tab]} search={location.search} activeOptions={{ exact: true }} />
            )
          }))}
        />
      </TabPageHead>
      {entry === 'available' ? (
        <AvailableMatches data={data} notices={notices} />
      ) : (
        <MatchList key={entry} entry={entry} data={data} notices={notices} history={history} />
      )}
    </main>
  );
}
