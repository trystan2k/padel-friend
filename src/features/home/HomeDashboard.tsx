import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '../../components/ui/AppHeader/AppHeader';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { CommunitySwitcher } from '../../components/ui/CommunitySwitcher/CommunitySwitcher';
import { Notice } from '../../components/ui/Notice/Notice';
import { TextLink } from '../../components/ui/TextLink/TextLink';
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

/** Switch in flight: community sections stay reset until a response with a newer `asOf` lands. */
type PendingSwitch = { target: string; since: string };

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
  onSelect,
  onRetry
}: {
  /** Null when the Home read failed: shown as an error, never as empty sections. */
  home: HomeData | null;
  playerId: string;
  displayName: string | null;
  level?: { display_level: number; reliability_percent: number };
  /** Null when the rating history is unknown. */
  levelTrend?: HomeLevelTrend | null;
  onSelect: (communityId: string) => void;
  onRetry: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [pending, setPending] = useState<PendingSwitch | null>(null);
  const switching = pending !== null && home !== null && home.asOf === pending.since;
  const communities = home?.communities;
  const list = communities?.status === 'ok' ? communities.value : [];
  const selectedId = pending && switching ? pending.target : (home?.selection.selectedId ?? null);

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
            <TextLink to="/onboarding/community">{t('home.noCommunity.action')}</TextLink>
          </Card>
        )}
        {home.selection.requestedUnavailable && (
          <Notice tone="neutral" render={<output />}>
            {t('home.selectionUnavailable')}
          </Notice>
        )}
        {switching && (
          <Notice tone="neutral" render={<output />}>
            {t('home.switching')}
          </Notice>
        )}
      </>
    );
  const ready = home !== null && !switching;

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
            selectedId !== null &&
            list.length > 0 && (
              <CommunitySwitcher
                label={t('home.switcherLabel')}
                communities={list}
                value={selectedId}
                onSelect={(target) => {
                  setPending({ target, since: home.asOf });
                  onSelect(target);
                }}
              />
            )
          }
        />
        {states}
        {ready && (
          <>
            <NextMatchSection home={home} playerName={displayName} />
            <ActionsSection section={home.actions} timezone={zone} />
            {home.matches.status !== 'error' && (
              <PlacesSection section={home.places} timezone={zone} />
            )}
          </>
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
                ready
                  ? rankOf(
                      home,
                      list.find(({ id }) => id === selectedId)
                    )
                  : null
              }
            />
          )}
        </HomeRegion>
      </div>
    </div>
  );
}
