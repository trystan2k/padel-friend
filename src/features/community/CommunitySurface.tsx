import * as stylex from '@stylexjs/stylex';
import { useLocation, useParams, useRouter, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { useRouteRefresh } from '../../lib/use-route-refresh';
import { ProfileError } from '../player/ProfileStates';
import { CommunityHead } from './CommunityHead';
import { CommunityNone } from './CommunityNone';
import { CommunityOverview } from './CommunityOverview';
import { CommunityRanking } from './CommunityRanking';
import { SwitchingContent } from './CommunitySwitcherSheet';
import { useCommunitySwitch } from './use-community-switch';
import { communityStyles as s } from './community-surface.styles';
import type { CommunitySurfaceData, CommunityView, RankingKind } from './community-surface';

export function CommunitySurfaceError({ error }: { error: unknown }) {
  const href = useLocation({ select: (location) => location.href });
  return <ProfileError error={error} next={encodeURIComponent(href)} />;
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
      />
      <SwitchingContent switching={switching}>
        {'view' in data && data.view === 'ranking' && data.status === 'ready' ? (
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
            {'view' in data && data.view === 'overview' && data.status === 'ready' && (
              <CommunityOverview key={data.selected.id} data={data} />
            )}
            {'view' in data && data.view === 'overview' && data.status === 'empty' && (
              <CommunityNone data={data} />
            )}
          </div>
        )}
      </SwitchingContent>
    </main>
  );
}

/** While a tab loads the head and its tabs stay; only the content waits. */
export function CommunityPending({ view }: { view: CommunityView }) {
  const { t } = useTranslation();
  const params = useParams({ strict: false });
  const search = useSearch({ strict: false });
  const chosen =
    'community' in search && typeof search.community === 'string' ? search.community : null;
  const communityId = params.communityId ?? chosen;
  return (
    <main data-community-view={view} data-route-chrome="navigation" {...stylex.props(s.page)}>
      <CommunityHead view={view} communityId={communityId} unread={null} />
      <output {...stylex.props(s.content, s.body)}>{t('profile.loading')}</output>
    </main>
  );
}
