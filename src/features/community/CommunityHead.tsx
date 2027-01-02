import { Link, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '../../components/ui/AppHeader/AppHeader';
import { CommunitySwitcher } from '../../components/ui/CommunitySwitcher/CommunitySwitcher';
import { SegmentedNav } from '../../components/ui/SegmentedControl/SegmentedNav';
import { TabPageHead } from '../../components/ui/TabPageHead/TabPageHead';
import { NotificationBadge } from '../notifications/NotificationBadge';

export type CommunityTab = 'overview' | 'ranking' | 'leagues';

type CommunityHeadProps = {
  view: CommunityTab;
  /** Null without a community to show: no tabs then. */
  communityId: string | null;
  /** The community name; without one the head is titled "Community". */
  name?: string;
  communities?: readonly { id: string; name: string }[];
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
  unread,
  by,
  action
}: CommunityHeadProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const select = (id: string) => {
    const params = { communityId: id };
    if (view === 'ranking')
      void navigate({ to: '/community/$communityId/ranking', params, search: { by } });
    else if (view === 'leagues') void navigate({ to: '/community/$communityId/leagues', params });
    else void navigate({ to: '/community/$communityId', params });
  };
  const label = t('home.switcherLabel');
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
        <TabPageHead
          title={t('appShell.nav.community')}
          switcher={
            <CommunitySwitcher
              label={label}
              communities={communities}
              value={null}
              onSelect={select}
            />
          }
        >
          {tabs}
        </TabPageHead>
      ) : (
        <TabPageHead
          variant="community"
          title={name ?? t('appShell.nav.community')}
          communities={
            communityId === null
              ? undefined
              : { label, items: communities, value: communityId, onSelect: select }
          }
        >
          {tabs}
        </TabPageHead>
      )}
    </>
  );
}
