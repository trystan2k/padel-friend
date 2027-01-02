import * as stylex from '@stylexjs/stylex';
import { Link, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Card } from '../../components/ui/Card/Card';
import type { IconName } from '../../components/ui/Icon/Icon';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { Notice } from '../../components/ui/Notice/Notice';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import type { HomeAction, HomeActivity, HomeData, HomePlace, HomeSection } from './home-contracts';
import { dateTimeLabel, dueLabel } from './home-format';
import { homeStyles as s } from './home.styles';
import { PlaceRow } from './PlaceRow';
import { NextMatchCard } from './NextMatchCard';
import { nextMatchStyles } from './next-match-card.styles';

type Translate = (key: string, options?: Record<string, unknown>) => string;

function useFormat() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  return {
    t: t as Translate,
    locale,
    day: (instant: string) =>
      new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
        new Date(instant)
      ),
    number: (value: number, options?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat(locale, { maximumFractionDigits: 2, ...options }).format(value)
  };
}

/** Unavailable, failed or empty reads are always shown as such, never as a successful zero. */
function Outcome<T>({
  section,
  empty,
  children
}: {
  section: HomeSection<T>;
  empty: string;
  children: (value: T) => ReactNode;
}) {
  const { t } = useTranslation();
  if (section.status === 'ok') return <>{children(section.value)}</>;
  const key =
    section.status === 'empty'
      ? empty
      : section.status === 'unavailable'
        ? 'home.sectionUnavailable'
        : 'home.sectionError';
  return (
    <Notice
      tone={section.status === 'error' ? 'error' : 'neutral'}
      role={section.status === 'error' ? 'alert' : undefined}
    >
      {t(key)}
    </Notice>
  );
}

/** A labelled Home region under a `SectionHeader`. */
export function HomeRegion({
  id,
  title,
  link,
  children
}: {
  id: string;
  title: string;
  link?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} {...stylex.props(s.section)}>
      <SectionHeader level={2} id={`${id}-heading`} title={title} link={link} />
      {children}
    </section>
  );
}

function AllMatches() {
  const { t } = useTranslation();
  return <TextLink to="/matches">{t('home.available.all')}</TextLink>;
}

/** The next match, or the card that says there is none. */
export function NextMatchSection({
  home,
  playerName
}: {
  home: HomeData;
  playerName: string | null;
}) {
  const { t, number } = useFormat();
  const { matches } = home;
  const title = t('home.nextMatch.title');
  // A failed read says so; it never becomes "no match".
  if (matches.status === 'error' || matches.status === 'unavailable')
    return (
      <HomeRegion id="home-next-match" title={title}>
        <Outcome section={matches} empty="home.sectionUnavailable">
          {() => null}
        </Outcome>
      </HomeRegion>
    );
  const next = matches.status === 'ok' ? matches.value.next : null;
  if (next)
    return (
      <HomeRegion id="home-next-match" title={title} link={<AllMatches />}>
        <NextMatchCard variant="planned" event={next} asOf={home.asOf} timezone={home.timezone} />
      </HomeRegion>
    );

  // Matches with room only in reserve are listed below but not promised here.
  const open = home.open_matches;
  const communityId = home.selection.selectedId;
  return (
    <HomeRegion id="home-next-match" title={title}>
      {open && open.count > 0 ? (
        <NextMatchCard
          variant="none"
          playerName={playerName}
          title={t('home.noMatch.waitingTitle')}
          sentence={
            open.exact
              ? t('home.noMatch.waiting', { count: open.count })
              : t('home.noMatch.waitingSome')
          }
          action={
            <ButtonLink to="/matches" variant="secondary" size="md" xstyle={nextMatchStyles.action}>
              {t('home.noMatch.find')}
            </ButtonLink>
          }
        />
      ) : (
        <NextMatchCard
          variant="none"
          playerName={playerName}
          title={t('home.noMatch.emptyTitle')}
          sentence={[
            t('home.noMatch.emptyBody'),
            home.member_count !== null &&
              t('home.noMatch.members', {
                count: home.member_count,
                formatted: number(home.member_count)
              })
          ]
            .filter(Boolean)
            .join(' ')}
          action={
            <ButtonLink
              to="/matches/create"
              search={communityId ? { communityId } : {}}
              variant="secondary"
              size="md"
              xstyle={nextMatchStyles.action}
            >
              {t('home.noMatch.create')}
            </ButtonLink>
          }
        />
      )}
    </HomeRegion>
  );
}

/** Up to two joinable matches. Hidden when there is none or when there is a next match. */
export function PlacesSection({
  section,
  timezone
}: {
  section: HomeSection<HomePlace[]>;
  timezone: string | null;
}) {
  const { t } = useFormat();
  if (section.status === 'empty' || section.status === 'unavailable') return null;
  return (
    <HomeRegion id="home-places" title={t('home.places.title')} link={<AllMatches />}>
      <Outcome section={section} empty="home.sectionUnavailable">
        {(places) => (
          <Card render={<ul />} xstyle={s.rows}>
            {places.map((place) => (
              <li key={place.event_id} {...stylex.props(s.rowItem)}>
                <PlaceRow place={place} timezone={timezone} />
              </li>
            ))}
          </Card>
        )}
      </Outcome>
    </HomeRegion>
  );
}

const ACTION_ICON: Record<HomeAction['kind'], { icon: IconName; tone: 'amber' | 'green' }> = {
  result_review: { icon: 'clipboard-check', tone: 'amber' },
  reconfirmation: { icon: 'hourglass', tone: 'amber' },
  organizer_requests: { icon: 'user-plus', tone: 'green' },
  group_filling: { icon: 'calendar', tone: 'green' },
  reserve_standby: { icon: 'calendar', tone: 'green' }
};

function actionCopy(
  t: Translate,
  locale: string,
  item: HomeAction,
  timezone: string | null
): { title: string; meta: string } {
  const date = dateTimeLabel(item.starts_at, locale, item.timezone, item.timezone !== timezone);
  const venueDate = `${item.venue_name} · ${date}`;
  switch (item.kind) {
    case 'result_review': {
      const due =
        item.deadline_at === null
          ? null
          : dueLabel(item.deadline_at, locale, item.timezone, item.timezone !== timezone);
      if (!item.review)
        return {
          title: t('home.actions.resultReview', {
            count: item.count ?? 1,
            venue: item.venue_name
          }),
          meta: due === null ? date : t('home.actions.due', { due })
        };
      // Word joiners keep a set score on one line.
      const score = item.review.sets
        .map((set) => `${set.team_a_games}\u2060–\u2060${set.team_b_games}`)
        .join(', ');
      const name = item.review.submitter_name;
      return {
        title: t('home.actions.reviewResult', { score }),
        meta:
          due === null
            ? venueDate
            : name === null
              ? t('home.actions.due', { due })
              : t('home.actions.fromDue', { name, due })
      };
    }
    case 'reconfirmation':
      return { title: t('home.actions.reconfirmation'), meta: venueDate };
    case 'organizer_requests':
      return { title: t('home.actions.organizerRequests', { count: item.count ?? 1 }), meta: date };
    case 'group_filling':
      return { title: t('home.actions.groupFilling'), meta: venueDate };
    default:
      return { title: t('home.actions.reserveStandby'), meta: venueDate };
  }
}

/** People waiting for an admin of the community on screen. */
export type HomeJoinRequests = { communityId: string; count: number };

/**
 * Hidden with nothing to do, unless a failed read may be hiding something. Join requests come from
 * their own read, so they show whatever became of the match actions.
 */
export function ActionsSection({
  section,
  joinRequests,
  timezone
}: {
  section: HomeSection<{ items: HomeAction[]; partial: boolean }>;
  joinRequests: HomeJoinRequests | null;
  timezone: string | null;
}) {
  const { t, locale } = useFormat();
  const noActions =
    section.status === 'empty' ||
    section.status === 'unavailable' ||
    (section.status === 'ok' && section.value.items.length === 0 && !section.value.partial);
  if (noActions && !joinRequests) return null;
  const items = section.status === 'ok' ? section.value.items : [];
  return (
    <HomeRegion id="home-actions" title={t('home.actions.title')}>
      {section.status === 'ok' && section.value.partial && (
        <Notice tone="neutral" render={<output />}>
          {t('home.actions.partial')}
        </Notice>
      )}
      {(joinRequests || items.length > 0) && (
        <Card render={<ul />} xstyle={s.rows}>
          {joinRequests && (
            <li {...stylex.props(s.rowItem)}>
              <ListRow
                icon="user-plus"
                tone="green"
                title={t('communitySurface.joinRequests', { count: joinRequests.count })}
                meta={t('communitySurface.reviewRequests')}
                render={
                  <Link
                    to="/community/$communityId/admin/requests"
                    params={{ communityId: joinRequests.communityId }}
                  />
                }
              />
            </li>
          )}
          {items.map((item) => (
            <li key={`${item.kind}-${item.event_id}`} {...stylex.props(s.rowItem)}>
              <ListRow
                {...actionCopy(t, locale, item, timezone)}
                {...ACTION_ICON[item.kind]}
                render={<Link to="/matches/$eventId" params={{ eventId: item.event_id }} />}
              />
            </li>
          ))}
        </Card>
      )}
      {section.status === 'error' && (
        <Outcome section={section} empty="home.sectionUnavailable">
          {() => null}
        </Outcome>
      )}
    </HomeRegion>
  );
}

function activityText(
  t: Translate,
  item: HomeActivity,
  number: (v: number, o?: Intl.NumberFormatOptions) => string
) {
  if (item.kind === 'rating')
    return t('home.activity.rating', {
      delta: number(item.delta, { signDisplay: 'exceptZero' }),
      level: number(item.level)
    });
  if (item.kind === 'adjustment')
    return t('home.activity.adjustment', { level: number(item.level) });
  return item.previous === null
    ? t('home.activity.rankNew', { position: number(item.position) })
    : t('home.activity.rank', { position: number(item.position), previous: number(item.previous) });
}

/** Shown by the community surface, not by Home. */
export function ActivitySection({ section }: { section: HomeSection<HomeActivity[]> }) {
  const { t, day, number } = useFormat();
  const router = useRouter();
  return (
    <HomeRegion id="home-activity" title={t('home.activity.title')}>
      {section.status === 'error' ? (
        <LoadError
          afterAction
          headingLevel={3}
          title={t('communitySurface.activityError')}
          onRetry={() => router.invalidate()}
        />
      ) : (
        <Outcome section={section} empty="home.activity.empty">
          {(items) => (
            <ul {...stylex.props(s.list)}>
              {items.map((item) => (
                <Card key={`${item.kind}-${item.at}`} render={<li />} xstyle={s.card}>
                  <p {...stylex.props(s.body)}>{activityText(t, item, number)}</p>
                  <p {...stylex.props(s.meta)}>
                    <time dateTime={item.at}>{day(item.at)}</time>
                    {' · '}
                    {t(
                      item.scope === 'global'
                        ? 'home.activity.scopeGlobal'
                        : 'home.activity.scopeCommunity'
                    )}
                  </p>
                </Card>
              ))}
            </ul>
          )}
        </Outcome>
      )}
    </HomeRegion>
  );
}
