import { useNavigate, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { CommunityInbox } from './CommunityInbox';
import { CommunitySuggestions } from './CommunitySuggestions';
import type { CommunitySurfaceData } from './community-surface';
import { waitingOf } from './waiting-communities';
import { WaitingCommunityList } from './WaitingCommunityList';

type Data = Extract<CommunitySurfaceData, { view: 'overview'; status: 'empty' }>;

/** Community without any membership (frame aEFil). */
export function CommunityNone({ data }: { data: Data }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const navigate = useNavigate();
  const { my_communities, suggestions, inbox } = data;
  const waiting = my_communities && waitingOf(my_communities, i18n.language);
  return (
    <>
      {waiting === null ? (
        <LoadError
          afterAction
          title={t('communitySurface.none.loadError')}
          onRetry={() => router.invalidate()}
        />
      ) : (
        waiting.length > 0 && (
          <section aria-label={t('communitySwitcher.notInYet')}>
            <WaitingCommunityList communities={waiting} />
          </section>
        )
      )}
      <section aria-label={t('communitySurface.none.title')}>
        <EmptyState
          icon="users"
          title={t('communitySurface.none.title')}
          body={t('communitySurface.none.body')}
          actions={[
            <ButtonLink
              key="start"
              to="/community/find"
              search={{ view: 'create' }}
              variant="secondary"
              size="md"
            >
              {t('communitySurface.none.start')}
            </ButtonLink>,
            <ButtonLink key="find" to="/community/find" size="md">
              {t('communitySurface.none.find')}
            </ButtonLink>
          ]}
        />
      </section>
      {suggestions ? (
        <CommunitySuggestions
          communities={suggestions}
          // The first community of the player opens at once.
          onJoined={(communityId) =>
            void navigate({ to: '/community/$communityId', params: { communityId } })
          }
        />
      ) : (
        <LoadError
          afterAction
          title={t('communitySurface.none.suggestionsError')}
          onRetry={() => router.invalidate()}
        />
      )}
      {(inbox.error || (inbox.items?.length ?? 0) > 0) && (
        <CommunityInbox initialItems={inbox.items} loadError={inbox.error} />
      )}
    </>
  );
}
