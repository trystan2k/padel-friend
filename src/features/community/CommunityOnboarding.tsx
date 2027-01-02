import * as stylex from '@stylexjs/stylex';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { Button } from '../../components/ui/Button/Button';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { Icon } from '../../components/ui/Icon/Icon';
import { Stepper } from '../../components/ui/Stepper/Stepper';
import { TextField } from '../../components/ui/TextField/TextField';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { CommunityResults } from './CommunityResults';
import { CreateCommunityView } from './CreateCommunityView';
import { ui } from './community-onboarding.styles';
import { useCommunityDiscovery, type DiscoveryPage } from './use-community-discovery';
import { useCommunityJoin } from './use-community-join';
import { normalizeReturnPath, optionalReturnPath } from '../auth/return-path';

type Search = { q?: string; view?: 'create'; next?: string };

const login = () => window.location.assign('/login?next=/onboarding/community');

export function CommunityOnboarding({
  search,
  data,
  next: returnPath
}: {
  search: Search;
  data: DiscoveryPage;
  next?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const router = useRouter();
  const routePending = useRouterState({
    select: (state) =>
      state.matches.some(
        (match) =>
          match.routeId === '/onboarding_/community' &&
          (match.status === 'pending' || match.isFetching)
      )
  });
  const create = search.view === 'create';
  const addressOf = (q: string) => ({
    ...(q ? { q } : {}),
    ...optionalReturnPath(returnPath)
  });
  const discovery = useCommunityDiscovery({
    query: search.q ?? '',
    creating: create,
    data,
    onSearch: (q) =>
      void navigate({ to: '/onboarding/community', search: addressOf(q), replace: true }),
    onExpired: login
  });
  const { draft, current, rows, nextOffset, listError, loadingMore } = discovery;
  const joins = useCommunityJoin({ onExpired: login });
  const safeNext = normalizeReturnPath(returnPath);
  const finish = useCallback(() => {
    if (returnPath) window.location.assign(safeNext);
    else void navigate({ to: '/dashboard' });
  }, [returnPath, safeNext, navigate]);

  return (
    <main {...stylex.props(ui.page)} data-community-screen={create ? 'creation' : 'discovery'}>
      {/* Back leaves discovery for the validated return path (default dashboard), never history. */}
      {!create && (
        <TopBar
          xstyle={ui.bar}
          titleAs="p"
          title={t('communityOnboarding.title')}
          backAction={{ label: t('communityOnboarding.discoveryBack'), onClick: finish }}
        />
      )}
      {create ? (
        <CreateCommunityView
          onFinish={finish}
          onExpired={login}
          onBack={() =>
            void navigate({
              to: '/onboarding/community',
              search: addressOf(discovery.keepDraft())
            })
          }
        />
      ) : (
        <div {...stylex.props(ui.content)}>
          <Stepper current={3} total={3} label={t('communityOnboarding.step')} />
          <h1 {...stylex.props(ui.title)}>{t('communityOnboarding.lead')}</h1>
          <p {...stylex.props(ui.help)}>{t('communityOnboarding.help')}</p>
          <search>
            <TextField
              id="community-search"
              name="q"
              autoCapitalize="none"
              spellCheck={false}
              type="search"
              label={t('communityOnboarding.searchLabel')}
              hideLabel
              leadingIcon={<Icon name="search" />}
              leadingIconSize="lg"
              value={draft}
              maxLength={80}
              placeholder={t('communityOnboarding.searchPlaceholder')}
              onChange={(event) => discovery.edit(event.target.value)}
            />
          </search>
          {listError && (
            <p role="alert" {...stylex.props(ui.error)}>
              {t('communityOnboarding.loadFailed')}
            </p>
          )}
          {listError && (
            <Button
              variant="secondary"
              busy={routePending}
              disabled={routePending}
              onClick={() => void router.invalidate()}
            >
              {t('communityOnboarding.retry')}
            </Button>
          )}
          {(routePending || !current) && (
            <output {...stylex.props(ui.status)}>{t('communityOnboarding.searchLoading')}</output>
          )}
          <div aria-busy={routePending || !current} {...stylex.props(ui.results)}>
            {current && !routePending && !listError && !rows.length && (
              <output {...stylex.props(ui.help)}>
                {t(
                  search.q ? 'communityOnboarding.emptySearch' : 'communityOnboarding.noCommunities'
                )}
              </output>
            )}
            <CommunityResults rows={rows} joins={joins} />
          </div>
          {nextOffset !== null && (
            <Button
              variant="secondary"
              busy={loadingMore}
              onClick={() => void discovery.loadMore()}
            >
              {t('communityOnboarding.loadMore')}
            </Button>
          )}
          <Button
            variant="secondary"
            size="md"
            onClick={() =>
              void navigate({
                to: '/onboarding/community',
                search: { ...addressOf(discovery.keepDraft()), view: 'create' }
              })
            }
          >
            {t('communityOnboarding.createEntry')}
          </Button>
          <StickyActions as="footer" xstyle={ui.actions} data-community-actions>
            <Button onClick={finish}>{t('communityOnboarding.done')}</Button>
          </StickyActions>
        </div>
      )}
    </main>
  );
}
