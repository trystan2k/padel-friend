import * as stylex from '@stylexjs/stylex';
import { Link, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import type { IconName } from '../../components/ui/Icon/Icon';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StatStrip } from '../../components/ui/StatStrip/StatStrip';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { ActivitySection } from '../home/HomeSections';
import { MatchCard } from '../matches/MatchCard';
import { CommunityInbox } from './CommunityInbox';
import { CommunityPlaces } from './CommunityPlaces';
import { communityStyles as s } from './community-surface.styles';
import type { CommunitySurfaceData } from './community-surface';

type Data = Extract<CommunitySurfaceData, { view: 'overview'; status: 'ready' }>;

/** Description, visibility, city and the figures of the community. */
function About({ data }: { data: Data }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { facts } = data;
  const number = new Intl.NumberFormat(i18n.language);
  if (!facts)
    return (
      <LoadError
        afterAction
        title={t('communitySurface.factsError')}
        onRetry={() => router.invalidate()}
      />
    );
  // Without a match or a game this week the figures say little: the member count is a pill then.
  const strip = facts.active_this_week > 0 || facts.upcoming_count > 0;
  const pills: { key: string; icon: IconName; text: string }[] = [
    {
      key: 'visibility',
      icon: facts.visibility === 'private' ? 'lock' : 'globe',
      text: t(`communitySurface.${facts.visibility}`)
    },
    ...(facts.city_label
      ? [{ key: 'city', icon: 'map-pin' as const, text: facts.city_label }]
      : []),
    ...(strip
      ? []
      : [
          {
            key: 'members',
            icon: 'users' as const,
            text: t('communitySwitcher.members', {
              count: facts.member_count,
              formatted: number.format(facts.member_count)
            })
          }
        ]),
    ...(data.role === 'admin'
      ? [{ key: 'admin', icon: 'shield' as const, text: t('communitySurface.admin') }]
      : [])
  ];
  return (
    <section aria-label={t('communitySurface.about')} {...stylex.props(s.group)}>
      {facts.description && <p {...stylex.props(s.description)}>{facts.description}</p>}
      {/* Safari drops list semantics from a list without markers. */}
      {/* oxlint-disable-next-line jsx-a11y/no-redundant-roles */}
      <ul role="list" {...stylex.props(s.pills)}>
        {pills.map((pill) => (
          <li key={pill.key} {...stylex.props(s.pill)}>
            <StatusBadge tone="neutral" icon={pill.icon}>
              {pill.text}
            </StatusBadge>
          </li>
        ))}
      </ul>
      {strip && (
        <StatStrip
          facts={[
            {
              value: number.format(facts.member_count),
              label: t('communitySurface.strip.members', { count: facts.member_count })
            },
            {
              value: number.format(facts.active_this_week),
              label: t('communitySurface.strip.activeWeek')
            },
            {
              value: number.format(facts.upcoming_count),
              label: t('communitySurface.strip.upcoming')
            }
          ]}
        />
      )}
    </section>
  );
}

function Upcoming({ data }: { data: Data }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { upcoming, facts } = data;
  const communityId = data.selected.id;
  const showZone = new Set(upcoming?.items.map((event) => event.timezone)).size > 1;
  return (
    <section aria-labelledby="community-upcoming" {...stylex.props(s.group)}>
      <SectionHeader
        level={2}
        id="community-upcoming"
        title={t('communitySurface.upcoming')}
        link={
          upcoming && upcoming.items.length > 0 ? (
            <TextLink to="/matches" search={{ community: communityId }}>
              {t('home.available.all')}
            </TextLink>
          ) : undefined
        }
      />
      {!upcoming ? (
        <LoadError
          afterAction
          headingLevel={3}
          title={t('communitySurface.upcomingError')}
          onRetry={() => router.invalidate()}
        />
      ) : upcoming.items.length === 0 ? (
        <EmptyState
          icon="calendar-plus"
          headingLevel={3}
          title={t('communitySurface.noMatchTitle')}
          body={t('communitySurface.noMatchBody')}
          actions={[
            data.role === 'admin' && facts?.visibility === 'private' && (
              <ButtonLink
                key="invite"
                to="/community/$communityId/admin/members"
                params={{ communityId }}
                variant="secondary"
                size="md"
              >
                {t('communitySurface.invite')}
              </ButtonLink>
            ),
            <ButtonLink key="create" to="/matches/create" search={{ communityId }} size="md">
              {t('matches.create')}
            </ButtonLink>
          ]}
        />
      ) : (
        upcoming.items.map((event) => (
          <MatchCard
            key={event.event_id}
            event={event}
            asOf={upcoming.asOf}
            dateInTime
            showZone={showZone}
          />
        ))
      )}
    </section>
  );
}

const ADMIN_ROWS = [
  { key: 'members', icon: 'users', to: '/community/$communityId/admin/members' },
  { key: 'venues', icon: 'map-pin', to: '/community/$communityId/admin/venues' },
  { key: 'settings', icon: 'settings', to: '/community/$communityId/admin/settings' },
  { key: 'audit', icon: 'history', to: '/community/$communityId/admin/audit' },
  { key: 'repairs', icon: 'wrench', to: '/community/$communityId/repairs' }
] as const;

/** The community home of a member or admin (frames Ex7RD and ZkM7i). */
export function CommunityOverview({ data }: { data: Data }) {
  const { t } = useTranslation();
  const communityId = data.selected.id;
  const admin = data.role === 'admin';
  const pending = admin ? (data.pending ?? 0) : 0;
  return (
    <>
      {pending > 0 && (
        <section aria-label={t('communitySurface.requestsLabel')}>
          <ListCard>
            <ListRow
              icon="user-plus"
              tone="amber"
              title={t('communitySurface.joinRequests', { count: pending })}
              meta={t('communitySurface.reviewRequests')}
              render={<Link to="/community/$communityId/admin/requests" params={{ communityId }} />}
            />
          </ListCard>
        </section>
      )}
      <About data={data} />
      <Upcoming data={data} />
      <CommunityPlaces data={data} />
      {admin && (
        <section aria-labelledby="community-run" {...stylex.props(s.group)}>
          <SectionHeader level={2} id="community-run" title={t('communitySurface.run.title')} />
          <ListCard>
            {ADMIN_ROWS.map((row) => (
              <ListRow
                key={row.key}
                icon={row.icon}
                title={t(`communitySurface.run.${row.key}`)}
                meta={t(`communitySurface.run.${row.key}Note`)}
                render={<Link to={row.to} params={{ communityId }} />}
              />
            ))}
          </ListCard>
        </section>
      )}
      <ActivitySection section={data.activity} />
      {/* Nobody else shows these messages, so they stay while there is one to read. */}
      {(data.inbox.error || (data.inbox.items?.length ?? 0) > 0) && (
        <CommunityInbox initialItems={data.inbox.items} loadError={data.inbox.error} />
      )}
    </>
  );
}
