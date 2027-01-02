import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '../../components/ui/AppHeader/AppHeader';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { Notice } from '../../components/ui/Notice/Notice';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { CommunitySwitcherSheet, SwitchingContent } from '../community/CommunitySwitcherSheet';
import { useCommunitySwitch } from '../community/use-community-switch';
import { NotificationBadge } from '../notifications/NotificationBadge';
import type { HomeData, HomeLevelTrend, HomeSkillRank } from './home-contracts';
import { dayPart, greetingDate } from './home-format';
import { HomeGreeting } from './HomeGreeting';
import { ActionsSection, HomeRegion, NextMatchSection, PlacesSection } from './HomeSections';
import { homeStyles as s } from './home.styles';
import { LevelCard, type LevelCardRank } from './LevelCard';

const GREETING = {
  morning: 'home.greetingMorning',
  afternoon: 'home.greetingAfternoon',
  evening: 'home.greetingEvening'
} as const;

/** Null when unknown. A known lack of a place is "not ranked"; a total is never derived. */
function rankOf(
  home: HomeData,
  community: { id: string; name: string } | undefined
): LevelCardRank | null {
  if (!community || home.ranking.status !== 'ok') return null;
  const { skill } = home.ranking.value;
  if (skill.status !== 'ok' && skill.status !== 'empty') return null;
  const value: HomeSkillRank | null = skill.status === 'ok' ? skill.value : null;
  const position = value?.status === 'ranked' ? value.position : null;
  const total = value?.rankedMembers ?? null;
  return {
    communityId: community.id,
    communityName: community.name,
    position,
    total: position !== null && total !== null && total >= position ? total : null
  };
}

/** Only an admin is told a count; none and a failed read both show nothing. */
function joinRequestsOf(home: HomeData) {
  const communityId = home.selection.selectedId;
  const community = home.my_communities?.find(({ id }) => id === communityId);
  if (community?.relation !== 'member' || community.role !== 'admin') return null;
  const count = community.pending_count ?? 0;
  return count > 0 ? { communityId: community.id, count } : null;
}

/**
 * Home (frames hKncV, UESso, tcgh1): header, greeting, next match, attention, places and level.
 * The bottom navigation is the protected shell's.
 */
export function HomeDashboard({
  home,
  playerId,
  displayName,
  level,
  levelTrend = null,
  onRetry
}: {
  /** Null when the Home read failed: shown as an error, never as empty sections. */
  home: HomeData | null;
  playerId: string;
  displayName: string | null;
  level?: { display_level: number; reliability_percent: number };
  /** Null when the rating history is unknown. */
  levelTrend?: HomeLevelTrend | null;
  onRetry: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { pending } = useCommunitySwitch();
  const communities = home?.communities;
  const list = communities?.status === 'ok' ? communities.value : [];
  const selectedId = home?.selection.selectedId ?? null;

  // Falsy children leave no gap in the content column.
  const states =
    home === null ? (
      <Notice
        tone="error"
        role="alert"
        action={
          <Button variant="secondary" size="sm" onClick={onRetry}>
            {t('home.retry')}
          </Button>
        }
      >
        {t('home.error')}
      </Notice>
    ) : (
      <>
        {home.communities.status === 'error' && (
          <Notice tone="error" role="alert">
            {t('home.communitiesError')}
          </Notice>
        )}
        {home.communities.status === 'empty' && (
          <Card render={<section />} aria-labelledby="home-no-community-heading" xstyle={s.card}>
            <h2 id="home-no-community-heading" {...stylex.props(s.cardTitle)}>
              {t('home.noCommunity.title')}
            </h2>
            <p {...stylex.props(s.body)}>{t('home.noCommunity.description')}</p>
            <TextLink to="/community/find">{t('home.noCommunity.action')}</TextLink>
          </Card>
        )}
        {home.selection.requestedUnavailable && (
          <Notice tone="neutral" render={<output />}>
            {t('home.selectionUnavailable')}
          </Notice>
        )}
      </>
    );

  const locale = i18n.resolvedLanguage ?? i18n.language;
  const zone = home?.timezone ?? null;
  const greeting =
    home === null || zone === null ? 'home.greeting' : GREETING[dayPart(home.asOf, zone)];

  return (
    <div id="home-top" {...stylex.props(s.root)}>
      <AppHeader
        as="div"
        brand={t('publicHomepage.brand')}
        actions={<NotificationBadge count={home?.unread ?? null} size="sm" />}
      />
      <div {...stylex.props(s.content)}>
        <HomeGreeting
          date={home && { instant: home.asOf, label: greetingDate(home.asOf, locale, zone) }}
          title={displayName ? t(greeting, { name: displayName }) : t('home.title')}
          switcher={
            home &&
            selectedId !== null && (
              <CommunitySwitcherSheet
                communities={list}
                myCommunities={home.my_communities}
                selectedId={selectedId}
                destination={(community) => ({
                  to: '/dashboard',
                  search: { community: community ?? undefined }
                })}
                read={(data: { home: HomeData | null }) => {
                  if (!data.home || data.home.communities.status === 'error') return 'failed';
                  return data.home.selection.requestedUnavailable ? 'notMember' : 'ok';
                }}
              />
            )
          }
        />
        {states}
        {home && (
          <SwitchingContent switching={pending !== null}>
            <NextMatchSection home={home} playerName={displayName} />
            <ActionsSection
              section={home.actions}
              joinRequests={joinRequestsOf(home)}
              timezone={zone}
            />
            {home.matches.status !== 'error' && (
              <PlacesSection section={home.places} timezone={zone} />
            )}
          </SwitchingContent>
        )}
        <HomeRegion
          id="home-level"
          title={t('home.levelTitle')}
          link={
            <TextLink to="/players/$playerId" params={{ playerId }}>
              {t('statistics.player.myStatistics')}
            </TextLink>
          }
        >
          {level && (
            <LevelCard
              level={level}
              trend={levelTrend}
              rank={
                home &&
                rankOf(
                  home,
                  list.find(({ id }) => id === selectedId)
                )
              }
              rankHidden={pending !== null}
            />
          )}
        </HomeRegion>
      </div>
    </div>
  );
}
