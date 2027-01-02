import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { AppHeader } from '../../components/ui/AppHeader/AppHeader';
import { Button } from '../../components/ui/Button/Button';
import { Notice } from '../../components/ui/Notice/Notice';
import { SegmentedNav } from '../../components/ui/SegmentedControl/SegmentedNav';
import { TabPageHead } from '../../components/ui/TabPageHead/TabPageHead';
import { CommunitySwitcherSheet, SwitchingContent } from '../community/CommunitySwitcherSheet';
import { useCommunitySwitch, type SwitchVerdict } from '../community/use-community-switch';
import { NotificationBadge } from '../notifications/NotificationBadge';
import { AvailableMatches } from './AvailableMatches';
import type { MatchEntry, MatchesData } from './load-matches';
import { matchListStyles as s } from './match-list.styles';
import { MyMatches } from './MyMatches';
import { PastMatches, type PastData } from './PastMatches';
import { searchKey } from './matches-search';
import { useMatchesLocation } from './use-matches-location';

const TAB_PATHS = { available: '/matches', my: '/matches/my', past: '/matches/past' } as const;

/** What each tab's loader answers; Past wraps the list in `data`. */
type TabData = MatchesData | { data: MatchesData; past: PastData };

function readSwitch(loaded: TabData): SwitchVerdict {
  const { chrome, list } = 'data' in loaded ? loaded.data : loaded;
  if (!chrome?.communities || list.failed || list.lost) return 'failed';
  if (chrome.unavailable) return 'notMember';
  return 'past' in loaded && loaded.past.history.status === 'error' ? 'failed' : 'ok';
}

/** The frame shared by the three tabs: header, title with community switcher, and page views. */
export function MatchesPage({
  entry,
  data: read,
  past: readPast
}: {
  entry: MatchEntry;
  data: MatchesData;
  /** Past only. */
  past?: PastData;
}) {
  const { t } = useTranslation();
  const location = useMatchesLocation();
  const title = useRef<HTMLHeadingElement>(null);
  // The last read that arrived: a later one that got no response leaves it on the screen.
  const [arrived, setArrived] = useState({ data: read, past: readPast });
  if (!read.list.lost && arrived.data !== read) setArrived({ data: read, past: readPast });
  const { data, past } = read.list.lost ? arrived : { data: read, past: readPast };
  const { chrome, list } = data;
  const communities = chrome?.communities ?? [];
  const busy = location.loading && searchKey(location.search) !== searchKey(read.list.requested);
  const selected = busy ? (location.search.community ?? null) : list.filters.community_id;
  const { pending } = useCommunitySwitch();
  // Also after Back: the old community's list never stays under the new name.
  const switching =
    pending !== null || (busy && location.search.community !== read.list.requested.community);
  /** `reread` is the tab's own: Retry is asked for on purpose, so it replaces added pages. */
  const notices = (reread: () => Promise<boolean>) => (
    <>
      {data !== read && (
        <Notice
          tone="warning"
          role="alert"
          action={
            <Button variant="secondary" size="sm" onClick={() => void reread()}>
              {t('matches.retry')}
            </Button>
          }
        >
          {t('matches.stale')}
        </Notice>
      )}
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
        titleRef={title}
        switcher={
          <CommunitySwitcherSheet
            communities={communities}
            myCommunities={chrome?.my_communities ?? null}
            selectedId={selected}
            allowAll
            destination={(community) => ({
              to: TAB_PATHS[entry],
              search: { ...location.search, community: community ?? undefined },
              resetScroll: false
            })}
            read={readSwitch}
          />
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
      {/* A community switch or a filter keeps the old list until the new one arrives. */}
      <div aria-live="polite" {...stylex.props(accessibilityStyles.visuallyHidden)}>
        {busy && t('matches.loading')}
      </div>
      <div aria-busy={busy || undefined}>
        <SwitchingContent switching={switching}>
          {entry === 'available' ? (
            <AvailableMatches data={data} latest={read.list} notices={notices} />
          ) : entry === 'my' ? (
            <MyMatches data={data} latest={read.list} notices={notices} titleRef={title} />
          ) : (
            past && <PastMatches data={data} latest={read.list} past={past} notices={notices} />
          )}
        </SwitchingContent>
      </div>
    </main>
  );
}
