import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { RadioChip } from '../../components/ui/Chip/RadioChip';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { RankHero, type RankStop } from '../../components/ui/RankHero/RankHero';
import { RankRow } from '../../components/ui/RankRow/RankRow';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { TextButton } from '../../components/ui/TextLink/TextLink';
import { firstName } from '../../lib/first-name';
import { useLoadMore } from '../../lib/use-load-more';
import { relativeStart, startTime } from '../home/home-format';
import type { HomeLeagueRank, HomeLeagueStanding } from '../home/home-contracts';
import type { LeagueNextMatch } from '../leagues/league-contracts';
import { formatDisplayLevel } from '../player/rating-config';
import { getCommunitySkillRanking } from './community-ranking.functions';
import type { CommunityRanking as Ranking, CommunityRankingRow } from './community-ranking';
import { styles } from './community-ranking.styles';
import type { CommunitySurfaceData, RankingKind } from './community-surface';
import { HowRankingWorks } from './HowRankingWorks';

type Data = Extract<CommunitySurfaceData, { view: 'ranking'; status: 'ready' }>;

const rankLinkId = (playerId: string) => `rank-link-${playerId}`;

/** A level can change between two pages: the order stays the ranking's own. */
const byLevel = (rows: CommunityRankingRow[]) => rows.sort((a, b) => b.level - a.level);

/** The gap in the hundredths that are shown, so the sentence and the two levels agree. */
const hundredths = (higher: number, lower: number) =>
  Math.round(higher * 100) - Math.round(lower * 100);

type Neighbours<T> = { self: T; ahead: T | null; behind: T | null; tied: T | null };

/** The gap line of a hero: who is around the viewer, and the sentence over the stretch. */
function useGap() {
  const { t } = useTranslation();
  return <T extends { display_name: string | null }>(
    { self, ahead, behind, tied }: Neighbours<T>,
    valueOf: (row: T) => number,
    textOf: (row: T) => string,
    sentence: (other: T, isAhead: boolean, name: string) => string
  ) => {
    const above = tied ?? ahead;
    const other = above ?? behind;
    if (!other) return undefined;
    const nameOf = (row: T) =>
      row.display_name ? firstName(row.display_name) : t('home.ranking.unnamed');
    const stop = (row: T, name = nameOf(row)): RankStop => ({
      name,
      avatarName: row.display_name,
      value: valueOf(row),
      valueText: textOf(row)
    });
    const said = (key: 'above' | 'below' | 'beside', row: T) =>
      t(`communitySurface.ranking.gap.${key}`, { name: nameOf(row), value: textOf(row) });
    return {
      self: stop(self, t('home.ranking.you')),
      ...(above && { ahead: stop(above) }),
      ...(behind && { behind: stop(behind) }),
      label: tied
        ? t('communitySurface.ranking.gap.levelWith', { name: nameOf(tied) })
        : sentence(other, Boolean(above), nameOf(other)),
      summary: [
        t('communitySurface.ranking.gap.self', { value: textOf(self) }),
        tied && said('beside', tied),
        ahead && said('above', ahead),
        behind && said('below', behind)
      ]
        .filter(Boolean)
        .join(' ')
    };
  };
}

function LevelHero({ members }: { members: Ranking }) {
  const { t, i18n } = useTranslation();
  const gapOf = useGap();
  const { self, ahead, behind, tied, total } = members;
  if (!self) return null;
  const level = (row: CommunityRankingRow) => formatDisplayLevel(row.level, i18n.language);
  const gap = gapOf(
    { self, ahead, behind, tied },
    (row) => row.level,
    level,
    (other, isAhead, name) => {
      const difference = isAhead
        ? hundredths(other.level, self.level)
        : hundredths(self.level, other.level);
      const values = { name, gap: formatDisplayLevel(difference / 100, i18n.language) };
      if (isAhead)
        return t(`communitySurface.ranking.gap.${difference ? 'toCatch' : 'justBehind'}`, values);
      return t(`communitySurface.ranking.gap.${difference ? 'aheadOf' : 'justAhead'}`, values);
    }
  );
  const movement =
    self.movement === null
      ? undefined
      : self.movement === 0
        ? t('communitySurface.ranking.unmoved')
        : t(`communitySurface.ranking.${self.movement > 0 ? 'movedUp' : 'movedDown'}`, {
            count: Math.abs(self.movement)
          });
  return (
    <RankHero
      figure={t('communitySurface.ranking.figure', { place: self.position })}
      label={t('communitySurface.ranking.ofMembers', { count: total })}
      // Without a line the level has nowhere else to show.
      detail={
        gap
          ? movement
          : [t('communitySurface.ranking.level', { level: level(self) }), movement]
              .filter(Boolean)
              .join(' · ')
      }
      gap={gap}
    />
  );
}

function MemberList({
  members,
  communityId,
  onExplain,
  explainRef
}: {
  members: Ranking;
  communityId: string;
  onExplain: () => void;
  explainRef: React.Ref<HTMLButtonElement>;
}) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language);
  const { items, last, loading, failed, showMore, statusRef, buttonRef } = useLoadMore({
    base: members,
    itemsOf: (page: Ranking) => page.entries,
    idOf: (row) => row.player_id,
    nextPage: ({ next_cursor: cursor }) =>
      cursor
        ? () => getCommunitySkillRanking({ data: { community_id: communityId, cursor } })
        : null,
    order: byLevel,
    linkId: rankLinkId
  });
  const places = new Map<number, number>();
  for (const { position } of items) places.set(position, (places.get(position) ?? 0) + 1);

  const row = (entry: CommunityRankingRow) => {
    const name = entry.display_name ?? t('home.ranking.unnamed');
    const shared =
      (places.get(entry.position) ?? 0) > 1 || (entry.is_self && members.tied !== null);
    const matches = t('communitySurface.ranking.matches', { count: entry.competitive_matches });
    const moved = entry.movement;
    return (
      <RankRow
        key={entry.player_id}
        place={number.format(entry.position)}
        placeLabel={t(`communitySurface.ranking.${shared ? 'placeShared' : 'place'}`, {
          place: entry.position
        })}
        movement={
          moved
            ? {
                direction: moved > 0 ? 'up' : 'down',
                places: number.format(Math.abs(moved)),
                label: t(`communitySurface.ranking.${moved > 0 ? 'rowUp' : 'rowDown'}`, {
                  count: Math.abs(moved)
                })
              }
            : undefined
        }
        name={
          entry.is_self
            ? entry.display_name
              ? t('communitySurface.selfName', { name })
              : t('home.ranking.you')
            : name
        }
        avatarName={entry.display_name}
        note={
          entry.provisional
            ? t('communitySurface.ranking.provisionalNote', { note: matches })
            : matches
        }
        value={formatDisplayLevel(entry.level, i18n.language)}
        self={entry.is_self}
        render={
          <Link
            id={rankLinkId(entry.player_id)}
            to="/players/$playerId"
            params={{ playerId: entry.player_id }}
            search={{ communityId }}
          />
        }
      />
    );
  };

  return (
    <section aria-labelledby="community-members" {...stylex.props(styles.members)}>
      <SectionHeader
        level={2}
        id="community-members"
        title={t('communitySurface.ranking.members')}
        link={
          <TextButton ref={explainRef} onClick={onExplain}>
            {t('communitySurface.ranking.howLink')}
          </TextButton>
        }
      />
      {items.length > 0 && (
        <ListCard render={<ol />} aria-labelledby="community-members">
          {items.map(row)}
        </ListCard>
      )}
      {/* The frame draws no count: it is announced only. */}
      {members.next_cursor && (
        <output ref={statusRef} tabIndex={-1} {...stylex.props(accessibilityStyles.visuallyHidden)}>
          {loading
            ? t('communitySurface.ranking.loadingMore')
            : last === members
              ? ''
              : last.next_cursor
                ? t('communitySurface.ranking.shown', {
                    shown: items.length,
                    count: members.total
                  })
                : t('communitySurface.ranking.allShown', { count: items.length })}
        </output>
      )}
      {failed && (
        <p role="alert" {...stylex.props(styles.error)}>
          {t('communitySurface.ranking.moreError')}
        </p>
      )}
      {last.next_cursor && (
        <Button
          ref={buttonRef}
          variant="secondary"
          size="md"
          disabled={loading}
          focusableWhenDisabled
          onClick={() => void showMore()}
        >
          {t('communitySurface.ranking.more')}
        </Button>
      )}
    </section>
  );
}

function LevelView({
  data,
  chips,
  statistics
}: {
  data: Data;
  chips: React.ReactNode;
  statistics: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const communityId = data.selected.id;
  const { members } = data;
  const [explaining, setExplaining] = useState(false);
  const explainRef = useRef<HTMLButtonElement>(null);
  const admin = data.adminCommunities.some(({ id }) => id === communityId);
  const alone = members?.self && members.total === 1;
  return (
    <>
      <div {...stylex.props(styles.place)}>
        {chips}
        {members === null ? (
          <LoadError
            title={t('communitySurface.ranking.errorTitle')}
            body={t('communitySurface.ranking.errorBody')}
            onRetry={() => router.invalidate()}
          />
        ) : members.self ? (
          <LevelHero members={members} />
        ) : (
          <EmptyState
            icon="list-ordered"
            title={t('communitySurface.ranking.notReadyTitle')}
            body={t('communitySurface.ranking.notReadyBody')}
            actions={
              <Button size="md" onClick={() => void router.invalidate()}>
                {t('loadError.retry')}
              </Button>
            }
          />
        )}
        {alone && (
          <EmptyState
            icon="user-plus"
            title={t('communitySurface.ranking.aloneTitle')}
            body={t('communitySurface.ranking.aloneBody')}
            actions={
              admin && (
                <ButtonLink
                  to="/community/$communityId/admin/members"
                  params={{ communityId }}
                  size="md"
                >
                  {t('communitySurface.invite')}
                </ButtonLink>
              )
            }
          />
        )}
      </div>
      {members && (
        <>
          <MemberList
            key={communityId}
            members={members}
            communityId={communityId}
            onExplain={() => setExplaining(true)}
            explainRef={explainRef}
          />
          <HowRankingWorks
            open={explaining}
            onOpenChange={setExplaining}
            total={members.total}
            returnFocus={explainRef}
          />
        </>
      )}
      {statistics && (
        <ListCard>
          <ListRow
            icon="chart-column"
            tone="green"
            title={t('home.ranking.statistics')}
            meta={t('communitySurface.ranking.statisticsHint')}
            render={<Link to="/community/$communityId/statistics" params={{ communityId }} />}
          />
        </ListCard>
      )}
    </>
  );
}

function LeagueHero({ league }: { league: HomeLeagueRank }) {
  const { t } = useTranslation();
  const gapOf = useGap();
  const detail = league.detail;
  const self = detail?.self;
  if (!detail || !self)
    return <p {...stylex.props(styles.text)}>{t('home.ranking.selfMissing')}</p>;
  const { ahead, behind, tied } = detail;
  // Nobody has a result: everyone shares first place with no match.
  if (self.matches === 0 && !ahead && !behind && !tied?.matches)
    return (
      <EmptyState
        icon="trophy"
        title={t('communitySurface.ranking.league.noResultsTitle')}
        body={t('communitySurface.ranking.league.noResultsBody')}
      />
    );
  // Each figure takes its own plural form.
  const record = {
    wins: t('communitySurface.ranking.league.won', { count: self.wins }),
    losses: t('communitySurface.ranking.league.lost', { count: self.losses }),
    draws: t('communitySurface.ranking.league.drawn', { count: self.draws })
  };
  return (
    <RankHero
      figure={t('communitySurface.ranking.figure', { place: self.position })}
      label={t('communitySurface.ranking.ofPlayers', { count: detail.participants })}
      detail={t(`communitySurface.ranking.league.${self.draws ? 'recordDrawn' : 'record'}`, record)}
      gap={gapOf<HomeLeagueStanding>(
        { self, ahead, behind, tied },
        (row) => row.wins,
        (row) => t('communitySurface.ranking.gap.wins', { count: row.wins }),
        (other, isAhead, name) => {
          const count = isAhead ? other.wins - self.wins : self.wins - other.wins;
          // Equal wins can still be a different place: never a distance then.
          if (count === 0) return t('communitySurface.ranking.gap.levelWith', { name });
          return t(`communitySurface.ranking.gap.${isAhead ? 'wins' : 'winsAhead'}`, { count });
        }
      )}
    />
  );
}

function NextMatchRow({ match, asOf }: { match: LeagueNextMatch; asOf: string }) {
  const { t, i18n } = useTranslation();
  return (
    <ListRow
      icon="swords"
      tone="green"
      title={t('communitySurface.ranking.league.nextMatch')}
      meta={t('communitySurface.ranking.league.nextMatchMeta', {
        day: relativeStart(asOf, match.starts_at, i18n.language, match.timezone).day,
        time: startTime(match.starts_at, i18n.language, match.timezone),
        venue: match.venue_name
      })}
      render={<Link to="/matches/$eventId" params={{ eventId: match.event_id }} />}
    />
  );
}

function LeagueView({
  data,
  chips,
  league
}: {
  data: Data;
  chips: React.ReactNode;
  /** Null when its read failed. */
  league: HomeLeagueRank | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const next = data.viewer?.next_match;
  return (
    <>
      <div {...stylex.props(styles.place)}>
        {chips}
        {league ? (
          <LeagueHero league={league} />
        ) : (
          <LoadError
            title={t('communitySurface.ranking.league.errorTitle')}
            onRetry={() => router.invalidate()}
          />
        )}
      </div>
      {league && (
        <>
          <ListCard>
            <ListRow
              key="standings"
              icon="list-ordered"
              tone="green"
              title={t('communitySurface.ranking.league.standings')}
              meta={t('communitySurface.ranking.league.standingsMeta', {
                count: league.detail?.participants ?? 0
              })}
              render={
                <Link
                  to="/community/$communityId/leagues/$leagueId"
                  params={{ communityId: data.selected.id, leagueId: league.league_id }}
                />
              }
            />
            {next && <NextMatchRow key="next" match={next} asOf={data.asOf} />}
          </ListCard>
          <p {...stylex.props(styles.text)}>{t('communitySurface.ranking.league.rule')}</p>
        </>
      )}
    </>
  );
}

/** The Ranking tab: members by level (frame y4Zeg), or the viewer's League place (WF3uW). */
export function CommunityRanking({ data, kind }: { data: Data; kind: RankingKind }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const section = data.ranking.status === 'ok' ? data.ranking.value.league : data.ranking;
  const league = section.status === 'ok' ? section.value : null;
  // Without an active League there is only the level view.
  const showLeague = kind === 'league' && section.status !== 'empty';
  const chips = (league || showLeague) && (
    <RadioGroup
      aria-label={t('communitySurface.ranking.rankBy')}
      value={showLeague ? 'league' : 'skill'}
      onValueChange={(value) =>
        void navigate({
          to: '/community/$communityId/ranking',
          params: { communityId: data.selected.id },
          search: { by: value === 'league' ? 'league' : undefined }
        })
      }
      {...stylex.props(styles.chips)}
    >
      <RadioChip value="skill">{t('communitySurface.ranking.byLevel')}</RadioChip>
      <RadioChip value="league">
        {league?.name ?? t('communitySurface.ranking.leagueChip')}
      </RadioChip>
    </RadioGroup>
  );
  return (
    <div {...stylex.props(styles.content)}>
      {showLeague ? (
        <LeagueView data={data} chips={chips} league={league} />
      ) : (
        <LevelView
          data={data}
          chips={chips}
          // With every ranking read lost (frame kMkqi) there is only the message.
          statistics={data.members !== null || section.status !== 'error'}
        />
      )}
    </div>
  );
}
