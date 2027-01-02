import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { Link, useCanGoBack, useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { RadioChip } from '../../components/ui/Chip/RadioChip';
import { ChipRow } from '../../components/ui/ChipRow/ChipRow';
import { CommunityRow } from '../../components/ui/CommunityRow/CommunityRow';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Icon } from '../../components/ui/Icon/Icon';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TextField } from '../../components/ui/TextField/TextField';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { firstName } from '../../lib/first-name';
import { CommunityResults } from './CommunityResults';
import { CreateCommunityView } from './CreateCommunityView';
import { find } from './community-find.styles';
import { ui } from './community-onboarding.styles';
import type { MyCommunity } from './my-communities';
import {
  useCommunityDiscovery,
  type DiscoveryPage,
  type ListedCommunity
} from './use-community-discovery';
import { useCommunityJoin, type Joined } from './use-community-join';

type Filter = 'instant' | 'approval';
type Invitation = Extract<MyCommunity, { relation: 'invited' }>;

type FindCommunityPageProps = {
  search: { q?: string; join?: Filter; view?: 'create' };
  data: DiscoveryPage & { invitations: Invitation[] };
};

const readFilter = (search: object): Filter | undefined =>
  'join' in search && (search.join === 'instant' || search.join === 'approval')
    ? search.join
    : undefined;

const login = () => window.location.assign('/login?next=/community/find');

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** A card joined in this list stays in its place when the list is read again without it. */
function withJoined(rows: ListedCommunity[], joined: Joined[], list: string): ListedCommunity[] {
  const shown = [...rows];
  for (const entry of joined.sort((a, b) => a.index - b.index))
    if (entry.list === list && !shown.some(({ id }) => id === entry.community.id))
      shown.splice(entry.index, 0, entry.community);
  return shown;
}

export function FindCommunityPage({ search, data }: FindCommunityPageProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const routePending = useRouterState({
    select: (state) =>
      state.matches.some(
        (match) =>
          match.routeId === '/_protected/community/find' &&
          (match.status === 'pending' || match.isFetching)
      )
  });
  const searchField = useRef<HTMLInputElement>(null);
  const [interacted, setInteracted] = useState(false);
  const query = search.q ?? '';
  const create = search.view === 'create';
  const addressOf = (q: string, join: Filter | undefined) => ({
    ...(q ? { q } : {}),
    ...(join ? { join } : {})
  });
  const show = (q: string, join: Filter | undefined) =>
    void navigate({ to: '/community/find', search: addressOf(q, join), replace: true });
  const discovery = useCommunityDiscovery({
    query,
    creating: create,
    ...(search.join && {
      joinPolicy: search.join === 'instant' ? ('instant' as const) : ('admin_approval' as const)
    }),
    data,
    // The filter of the latest address: its read may still be running.
    onSearch: (q) => show(q, readFilter(router.latestLocation.search)),
    onExpired: login
  });
  const joins = useCommunityJoin({ onExpired: login });
  const { draft, current, nextOffset, listError, loadingMore } = discovery;

  if (create)
    return (
      <main data-route-chrome="navigation" {...stylex.props(ui.page)}>
        <CreateCommunityView
          initialName={query}
          backLabel={t('communityOnboarding.discoveryBack')}
          onExpired={login}
          onBack={() => {
            discovery.keepDraft();
            if (canGoBack) router.history.back();
            else void navigate({ to: '/community/find', search: addressOf(query, search.join) });
          }}
          onCreated={(communityId) =>
            void navigate({
              to: '/community/$communityId',
              params: { communityId },
              replace: true
            })
          }
        />
      </main>
    );

  const list = JSON.stringify([query, search.join]);
  const rows = current
    ? withJoined(discovery.rows, Object.values(joins.joined), list)
    : discovery.rows;
  const text = draft.trim();
  const invitations = data.invitations.filter(({ name }) => plain(name).includes(plain(text)));
  const loading = routePending || !current;
  const settled = !loading && !listError;
  const startOne = () =>
    void navigate({
      to: '/community/find',
      search: { ...addressOf(discovery.keepDraft(), search.join), view: 'create' }
    });
  const edit = (value: string) => {
    setInteracted(true);
    discovery.edit(value);
  };
  const filter = (join: Filter | undefined) => {
    setInteracted(true);
    show(discovery.keepDraft(), join);
  };

  const empty = () => {
    if (text) {
      // A matching invitation is the answer to the search.
      if (invitations.length) return null;
      return (
        <EmptyState
          icon="search-x"
          title={t('communityFind.noMatchTitle', { query: text })}
          body={t('communityFind.noMatchBody')}
          actions={[
            <Button
              key="clear"
              variant="secondary"
              size="md"
              onClick={() => {
                edit('');
                searchField.current?.focus();
              }}
            >
              {t('communityFind.clearSearch')}
            </Button>,
            <Button key="start" size="md" onClick={startOne}>
              {t('communityFind.startOne')}
            </Button>
          ]}
        />
      );
    }
    if (search.join)
      return (
        <EmptyState
          icon="search-x"
          title={t('communityFind.noFilterTitle', {
            filter: t(
              search.join === 'instant'
                ? 'communityFind.filterInstant'
                : 'communityFind.filterApproval'
            )
          })}
          body={t('communityFind.noFilterBody')}
          actions={
            <Button
              size="md"
              onClick={() => {
                // The button goes with the card, so focus goes to the search field.
                searchField.current?.focus();
                filter(undefined);
              }}
            >
              {t('communityFind.showAll')}
            </Button>
          }
        />
      );
    return (
      <EmptyState
        icon="users"
        title={t('communityOnboarding.noCommunities')}
        body={t('communityFind.noneBody')}
        actions={
          <Button size="md" onClick={startOne}>
            {t('communityFind.startOne')}
          </Button>
        }
      />
    );
  };

  return (
    <main data-route-chrome="navigation" {...stylex.props(ui.page)}>
      <TopBar
        xstyle={ui.bar}
        title={t('communityFind.title')}
        backAction={{
          label: t('communityOnboarding.discoveryBack'),
          onClick: () => {
            if (canGoBack) router.history.back();
            else void navigate({ to: '/community' });
          }
        }}
      />
      <div {...stylex.props(find.content)}>
        <div {...stylex.props(find.group)}>
          <search>
            <TextField
              id="community-search"
              name="q"
              ref={searchField}
              autoCapitalize="none"
              spellCheck={false}
              type="search"
              xstyle={find.input}
              label={t('communityOnboarding.searchLabel')}
              hideLabel
              leadingIcon={<Icon name="search" />}
              leadingIconSize="lg"
              {...(draft && {
                trailingAction: {
                  label: t('communityFind.clearSearch'),
                  icon: <Icon name="x" />,
                  onClick: () => {
                    edit('');
                    searchField.current?.focus();
                  }
                }
              })}
              value={draft}
              maxLength={80}
              placeholder={t('communityOnboarding.searchPlaceholder')}
              onChange={(event) => edit(event.target.value)}
            />
          </search>
          <ChipRow
            xstyle={find.chips}
            render={
              <RadioGroup
                aria-label={t('communityFind.filterLabel')}
                value={search.join ?? 'all'}
                onValueChange={(value) =>
                  filter(value === 'instant' || value === 'approval' ? value : undefined)
                }
              />
            }
          >
            <RadioChip value="all">{t('communityFind.filterAll')}</RadioChip>
            <RadioChip value="instant">{t('communityFind.filterInstant')}</RadioChip>
            <RadioChip value="approval">{t('communityFind.filterApproval')}</RadioChip>
          </ChipRow>
        </div>
        {invitations.length > 0 && (
          <ListCard aria-label={t('communityFind.invitations')}>
            {invitations.map((invitation) => (
              <CommunityRow
                key={invitation.id}
                name={invitation.name}
                glyph={Array.from(invitation.name.trim())[0]?.toLocaleUpperCase(
                  i18n.resolvedLanguage
                )}
                state="waiting"
                note={
                  invitation.inviter_name === null
                    ? t('communitySwitcher.invited')
                    : t('communitySwitcher.invitedBy', { name: firstName(invitation.inviter_name) })
                }
                status={
                  <StatusBadge tone="warning">{t('communitySwitcher.invitedPill')}</StatusBadge>
                }
                render={
                  <Link to="/community/$communityId/join" params={{ communityId: invitation.id }} />
                }
              />
            ))}
          </ListCard>
        )}
        <div aria-busy={loading} {...stylex.props(find.group)}>
          {/* With results on screen the note sits beside their heading, so nothing moves. */}
          {rows.length > 0 && (
            <SectionHeader
              level={2}
              title={t('communityFind.publicTitle')}
              {...(loading && { tag: t('communityOnboarding.searchLoading') })}
            />
          )}
          {loading && !rows.length && (
            <p {...stylex.props(ui.status)}>{t('communityOnboarding.searchLoading')}</p>
          )}
          {settled && !rows.length && empty()}
          {listError && !rows.length && (
            <LoadError
              title={t('communityOnboarding.loadFailed')}
              afterAction={interacted}
              onRetry={() => router.invalidate()}
            />
          )}
          <CommunityResults rows={rows} joins={joins} headingLevel={3} list={list} />
        </div>
        {listError && rows.length > 0 && (
          <>
            <p role="alert" {...stylex.props(ui.error)}>
              {t('communityOnboarding.loadFailed')}
            </p>
            <Button
              variant="secondary"
              busy={routePending}
              onClick={() => void router.invalidate()}
            >
              {t('communityOnboarding.retry')}
            </Button>
          </>
        )}
        {nextOffset !== null && (
          <Button variant="secondary" busy={loadingMore} onClick={() => void discovery.loadMore()}>
            {t('communityOnboarding.loadMore')}
          </Button>
        )}
        <div aria-live="polite" {...stylex.props(accessibilityStyles.visuallyHidden)}>
          {loading
            ? t('communityOnboarding.searchLoading')
            : settled && t('communityFind.loaded', { count: rows.length })}
        </div>
      </div>
      {joins.lastJoined && (
        <StickyActions as="footer" helper={t('communityFind.youAreIn')} xstyle={ui.actions}>
          <ButtonLink to="/community/$communityId" params={{ communityId: joins.lastJoined.id }}>
            {t('communityFind.goTo', { name: joins.lastJoined.name })}
          </ButtonLink>
        </StickyActions>
      )}
    </main>
  );
}
