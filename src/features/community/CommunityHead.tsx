import { Link, useParams } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '../../components/ui/AppHeader/AppHeader';
import { SegmentedNav } from '../../components/ui/SegmentedControl/SegmentedNav';
import { TabPageHead } from '../../components/ui/TabPageHead/TabPageHead';
import { NotificationBadge } from '../notifications/NotificationBadge';
import { CommunitySwitcherSheet } from './CommunitySwitcherSheet';
import type { MyCommunity } from './my-communities';
import type { CommunitySurfaceData } from './community-surface';
import type { LeaguesTabData } from '../leagues/leagues-tab';
import type { LeagueRefusal } from '../leagues/league-errors';
import { useCommunitySwitch, type SwitchVerdict } from './use-community-switch';

export type CommunityTab = 'overview' | 'ranking' | 'leagues';

type CommunityHeadProps = {
  view: CommunityTab;
  /** Null without a community to show: no tabs then. */
  communityId: string | null;
  /** The community name; without one the head is titled "Community". */
  name?: string;
  communities?: readonly { id: string; name: string }[];
  myCommunities?: readonly MyCommunity[] | null;
  unread: number | null;
  /** The ranking view, kept when the community changes. */
  by?: 'league';
  /** An icon button beside the bell, in the app header. */
  action?: ReactNode;
};

/** The head every Community tab shares, so nothing moves from one tab to the next. */
export function CommunityHead({
  view,
  communityId,
  name,
  communities = [],
  myCommunities = null,
  unread,
  by,
  action
}: CommunityHeadProps) {
  const { t } = useTranslation();
  // The tab's index page keeps its own address, so its head stays mounted and keeps the focus.
  const scoped = useParams({ strict: false }).communityId !== undefined;
  const { pending } = useCommunitySwitch();
  const destination = (id: string | null) => {
    const params = { communityId: id ?? '' };
    if (view === 'ranking')
      return { to: '/community/$communityId/ranking', params, search: { by } } as const;
    if (view === 'leagues') return { to: '/community/$communityId/leagues', params } as const;
    return scoped
      ? ({ to: '/community/$communityId', params } as const)
      : ({ to: '/community', search: { community: id ?? undefined } } as const);
  };
  const read = (data: CommunitySurfaceData | LeaguesTabData | LeagueRefusal): SwitchVerdict => {
    if ('refused' in data) return 'notMember';
    if (!('status' in data)) return 'ok';
    if (data.status === 'error') return 'failed';
    if (data.status !== 'ready') return 'notMember';
    // "By league" is kept only for a community with an active League.
    if (by && 'view' in data && data.view === 'ranking') {
      const ranking = data.ranking.status === 'ok' ? data.ranking.value.league : null;
      if (ranking?.status !== 'ok')
        return {
          destination: {
            to: '/community/$communityId/ranking',
            params: { communityId: data.selected.id }
          }
        };
    }
    return 'ok';
  };
  const switcher = (look: 'pill' | 'heading') =>
    communities.length > 0 && (
      <CommunitySwitcherSheet
        look={look}
        communities={communities}
        myCommunities={myCommunities}
        selectedId={communityId}
        destination={destination}
        read={read}
      />
    );
  const tabs = communityId !== null && (
    <SegmentedNav
      label={t('communitySurface.navigation')}
      items={[
        {
          key: 'overview',
          label: t('communitySurface.overview'),
          current: view === 'overview',
          render: (
            <Link
              to="/community/$communityId"
              params={{ communityId }}
              activeOptions={{ exact: true }}
            />
          )
        },
        {
          key: 'ranking',
          label: t('home.ranking.title'),
          current: view === 'ranking',
          render: (
            <Link
              to="/community/$communityId/ranking"
              params={{ communityId }}
              activeOptions={{ exact: true }}
            />
          )
        },
        {
          key: 'leagues',
          label: t('communitySurface.leagues'),
          current: view === 'leagues',
          render: <Link to="/community/$communityId/leagues" params={{ communityId }} />
        }
      ]}
    />
  );
  // A community the reader cannot see has no name, but the others can still be chosen.
  const elsewhere = communityId === null && communities.length > 0;
  return (
    <>
      <AppHeader
        as="div"
        brand={t('publicHomepage.brand')}
        actions={
          <>
            {action}
            <NotificationBadge count={unread} size="sm" />
          </>
        }
        // On every tab, so the wordmark does not change size between them.
        compact
      />
      {elsewhere ? (
        <TabPageHead title={t('appShell.nav.community')} switcher={switcher('pill')}>
          {tabs}
        </TabPageHead>
      ) : (
        <TabPageHead
          variant="community"
          title={pending?.name ?? name ?? t('appShell.nav.community')}
          switcher={communityId !== null && switcher('heading')}
        >
          {tabs}
        </TabPageHead>
      )}
    </>
  );
}
