import { Link, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { TabBar } from '../../components/ui/TabBar/TabBar';
import { parseHomeSearch } from '../home/home.validators';
import { resolveAppShell } from './app-shell';

/**
 * The one bottom navigation of the protected app: Home, Matches, central Create, Community, Me.
 * Ranking is not a destination; it is reached inside Community. Visibility and the current tab
 * come from the path alone (resolveAppShell).
 */
export function AppShell() {
  const { t } = useTranslation();
  const location = useRouterState({ select: (state) => state.location });
  const { visible, active } = resolveAppShell(location.pathname);
  const scopedId =
    active === 'community'
      ? parseHomeSearch({ community: location.pathname.split('/')[2] }).community
      : undefined;
  // Home, Matches and Community keep the chosen community between them.
  const community = scopedId ?? parseHomeSearch(location.search).community;
  if (!visible) return null;
  return (
    <TabBar
      label={t('appShell.navigation')}
      items={[
        {
          key: 'home',
          label: t('appShell.nav.home'),
          icon: 'house',
          active: active === 'home',
          render: <Link to="/dashboard" search={{ community }} activeOptions={{ exact: true }} />
        },
        {
          key: 'matches',
          label: t('appShell.nav.matches'),
          icon: 'calendar',
          active: active === 'matches',
          render: <Link to="/matches" search={{ community }} />
        },
        {
          key: 'create',
          label: t('appShell.nav.create'),
          icon: 'plus',
          active: false,
          primary: true,
          render: <Link to="/matches/create" search={community ? { communityId: community } : {}} />
        },
        {
          key: 'community',
          label: t('appShell.nav.community'),
          icon: 'users',
          active: active === 'community',
          render: scopedId ? (
            <Link
              to="/community/$communityId"
              params={{ communityId: scopedId }}
              activeOptions={{ exact: true }}
            />
          ) : (
            <Link to="/community" search={{ community }} activeOptions={{ exact: true }} />
          )
        },
        {
          key: 'me',
          label: t('appShell.nav.me'),
          icon: 'user',
          active: active === 'me',
          render: <Link to="/me" />
        }
      ]}
    />
  );
}
