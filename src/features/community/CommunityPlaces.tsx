import * as stylex from '@stylexjs/stylex';
import { Link, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { capitalizeFirst } from '../../lib/capitalize-first';
import { communityStyles as s } from './community-surface.styles';
import type { CommunitySurfaceData, LeaguePlace } from './community-surface';

type Data = Extract<CommunitySurfaceData, { view: 'overview'; status: 'ready' }>;

/** A row that stands in place of one that did not load. */
function RetryRow({ title }: { title: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <ListRow
      icon="refresh-cw"
      tone="amber"
      title={title}
      meta={t('loadError.retry')}
      // oxlint-disable-next-line jsx-a11y/control-has-associated-label, design-system/no-raw-control -- ListRow names and styles it
      render={<button type="button" onClick={() => void router.invalidate()} />}
    />
  );
}

function LevelRow({ data }: { data: Data }) {
  const { t, i18n } = useTranslation();
  const { members } = data;
  if (!members) return <RetryRow title={t('communitySurface.place.levelError')} />;
  const { self, total } = members;
  const moved = self?.movement ?? null;
  const note = !self
    ? t('communitySurface.place.notRankedNote')
    : moved === null
      ? undefined
      : moved === 0
        ? t('communitySurface.ranking.unmoved')
        : t(`communitySurface.ranking.${moved > 0 ? 'rowUp' : 'rowDown'}`, {
            count: Math.abs(moved)
          });
  return (
    <ListRow
      icon="chart-no-axes-column-increasing"
      tone="green"
      title={
        self
          ? t('communitySurface.place.byLevel', {
              count: self.position,
              ordinal: true,
              total: new Intl.NumberFormat(i18n.language).format(total)
            })
          : t('communitySurface.place.notRanked')
      }
      meta={note}
      render={
        <Link to="/community/$communityId/ranking" params={{ communityId: data.selected.id }} />
      }
    />
  );
}

function LeagueRow({
  league,
  communityId
}: {
  league: Extract<LeaguePlace, { status: 'ok' }>;
  communityId: string;
}) {
  const { t, i18n } = useTranslation();
  const { self } = league;
  const placed = self !== null && !league.unplayed;
  const figure = (key: 'won' | 'lost' | 'drawn', count: number) =>
    t(`communitySurface.ranking.league.${key}`, { count });
  const note = !self
    ? t('home.ranking.selfMissing')
    : league.unplayed
      ? t('communitySurface.ranking.league.noResultsTitle')
      : t(`communitySurface.ranking.league.${self.draws ? 'recordDrawn' : 'record'}`, {
          wins: figure('won', self.wins),
          losses: figure('lost', self.losses),
          draws: figure('drawn', self.draws)
        });
  return (
    <ListRow
      icon="trophy"
      tone="green"
      title={
        placed
          ? t('communitySurface.place.inLeague', {
              count: self.position,
              ordinal: true,
              total: new Intl.NumberFormat(i18n.language).format(league.players),
              league: league.name
            })
          : league.name
      }
      meta={note}
      render={
        <Link
          to="/community/$communityId/leagues/$leagueId"
          params={{ communityId, leagueId: league.id }}
        />
      }
    />
  );
}

/** The viewer's places in the community, and the way to its statistics. */
export function CommunityPlaces({ data }: { data: Data }) {
  const { t, i18n } = useTranslation();
  const { league, busiest } = data;
  const communityId = data.selected.id;
  const month =
    busiest &&
    capitalizeFirst(
      new Intl.DateTimeFormat(i18n.language, { month: 'long', timeZone: 'UTC' }).format(
        new Date(`${busiest}-01T00:00:00Z`)
      ),
      i18n.language
    );
  return (
    <section aria-labelledby="community-places" {...stylex.props(s.group)}>
      <SectionHeader level={2} id="community-places" title={t('communitySurface.place.title')} />
      <ListCard>
        {[
          <LevelRow key="level" data={data} />,
          ...(league.status === 'ok'
            ? [<LeagueRow key="league" league={league} communityId={communityId} />]
            : league.status === 'failed'
              ? [<RetryRow key="league" title={t('communitySurface.place.leagueError')} />]
              : []),
          <ListRow
            key="statistics"
            icon="chart-column"
            title={t('communitySurface.place.statistics')}
            meta={month ? t('communitySurface.place.busiest', { month }) : undefined}
            render={<Link to="/community/$communityId/statistics" params={{ communityId }} />}
          />
        ]}
      </ListCard>
    </section>
  );
}
