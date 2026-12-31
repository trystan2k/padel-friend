import { Button as BaseButton } from '@base-ui/react/button';
import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Button } from '../../components/ui/Button/Button';
import { Chip } from '../../components/ui/Chip/Chip';
import { ChipRow } from '../../components/ui/ChipRow/ChipRow';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { Notice } from '../../components/ui/Notice/Notice';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { TextLink, textLinkProps } from '../../components/ui/TextLink/TextLink';
import { useStaleNotice } from '../../components/RefreshStatusProvider';
import { useHoldPageReread } from '../../lib/page-reread';
import { TopBar, TopBarActionLink } from '../../components/ui/TopBar/TopBar';
import { dateTimeLabel, startTime } from '../home/home-format';
import { DeclineRequestSheet } from '../matches/DeclineRequestSheet';
import { centerStyles as styles } from './notification-center.styles';
import type { NotificationCategory, NotificationDto, NotificationPage } from './notification-model';
import { daysAgo } from './notification-time';
import { NotificationInboxRow } from './NotificationInboxRow';
import { NotificationsSkeleton } from './NotificationsSkeleton';
import { useAnswerPlaceRequest } from './use-answer-place-request';
import {
  useNotificationAttention,
  type AttentionItem,
  type NotificationAttention
} from './use-notification-attention';
import { useNotifications } from './use-notifications';

const categories: NotificationCategory[] = ['all', 'matches', 'results', 'community', 'rankings'];

export type InboxNextMatch = {
  event_id: string;
  venue_name: string;
  starts_at: string;
  timezone: string;
  court_notes: string | null;
};

type NotificationsPageProps = {
  initial: NotificationPage;
  /** Null when that read failed. */
  attention: NotificationAttention | null;
  /** The selected community's zone, null when unknown. */
  timezone: string | null;
  /** Shown when there is nothing at all. */
  nextMatch?: InboxNextMatch | null;
};

export function NotificationsPage({
  initial,
  attention: initialAttention,
  timezone,
  nextMatch = null
}: NotificationsPageProps) {
  const { t, i18n } = useTranslation();
  const timeZone = timezone ?? 'UTC';
  const [category, setCategory] = useState<NotificationCategory>('all');
  const [changed, setChanged] = useState(false);
  const feed = useNotifications(initial, category, true);
  // The feed has its own reader, pages and all: the loader only seeded it.
  useHoldPageReread();
  const attention = useNotificationAttention(initialAttention, category);
  // It reports failed re-reads with its own retry: the page adds only what that does not cover.
  const reported = useStaleNotice();
  const previousCount = useRef(feed.unreadCount);
  const [countAnnouncement, setCountAnnouncement] = useState('');
  const filters = useRef<HTMLElement>(null);
  const page = useRef<HTMLElement>(null);

  useEffect(() => {
    if (feed.unreadCount !== null && previousCount.current !== feed.unreadCount) {
      setCountAnnouncement(
        t(feed.unreadCount === 1 ? 'notifications.unread_one' : 'notifications.unread_other', {
          count: feed.unreadCount
        })
      );
      previousCount.current = feed.unreadCount;
    }
  }, [feed.unreadCount, t]);

  useEffect(() => {
    filters.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [category]);

  // Removed by id at render, so a notice never shows twice, also after older pages load.
  const waitingIds = new Set(attention.items.map((item) => item.id));
  const rest = feed.rows.filter((row) => !waitingIds.has(row.id));
  const isToday = (row: NotificationDto) => daysAgo(row.created_at, feed.asOf, timeZone) === 0;
  // The feed keeps its sequence order: groups are partitions, never re-sorted.
  const groups = [
    { key: 'today', rows: rest.filter(isToday) },
    { key: 'earlier', rows: rest.filter((row) => !isToday(row)) }
  ].filter((group) => group.rows.length > 0);

  // Where focus goes once an answered row has left: the row in its place, else a heading.
  const answeredIndex = useRef(0);
  const focusTarget = () => {
    const root = page.current;
    const rows = root?.querySelectorAll<HTMLElement>('[data-group="needsYou"] a[aria-describedby]');
    const next = rows?.[Math.min(answeredIndex.current, rows.length - 1)];
    const target = next ?? root?.querySelector<HTMLElement>('[data-group] h2');
    const fallback = target ?? root?.querySelector<HTMLElement>('h1');
    if (fallback && !next) fallback.tabIndex = -1;
    return fallback ?? null;
  };
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (focusRequest) focusTarget()?.focus();
    // `focusTarget` reads the DOM of the render that committed this request.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  const readAll = async () => {
    await Promise.all([attention.reload(), feed.refresh({ silent: true })]);
  };
  const request = useAnswerPlaceRequest({
    onAnswered: async (item) => {
      if (await feed.markRead(item.id, item)) attention.patchRead(item.id);
      await readAll();
    },
    onOutdated: readAll
  });

  const [declining, setDeclining] = useState<AttentionItem | null>(null);
  const declineTrigger = useRef<HTMLElement | null>(null);
  const afterDecline = {
    get current() {
      return focusTarget();
    }
  };

  const approve = async (item: AttentionItem, index: number) => {
    answeredIndex.current = index;
    const outcome = await request.answer(item, 'approve');
    if (outcome === 'answered' || outcome === 'outdated') setFocusRequest((count) => count + 1);
  };
  const decline = async () => {
    if (!declining) return;
    const outcome = await request.answer(declining, 'reject');
    if (outcome !== 'answered') return;
    declineTrigger.current = null;
    setDeclining(null);
  };

  const open = (item: NotificationDto) => () => {
    if (item.read_at) return;
    void feed.markRead(item.id, item).then((done) => done && attention.patchRead(item.id));
  };
  const markAll = async () => {
    await feed.markAll();
    await attention.reload();
  };

  const row = (item: NotificationDto) => ({
    item,
    asOf: feed.asOf,
    timeZone,
    onOpen: open(item)
  });
  const group = (key: string, title: string, children: ReactNode, link?: ReactNode) => (
    <section
      key={key}
      data-group={key}
      aria-labelledby={`notifications-${key}`}
      {...stylex.props(styles.group)}
    >
      <SectionHeader id={`notifications-${key}`} level={2} title={title} link={link} />
      {children}
    </section>
  );

  const hasContent = attention.items.length > 0 || feed.rows.length > 0;
  const loading = !hasContent && changed && (feed.loading || attention.loading);
  const failed = feed.error && !hasContent;
  const empty = !hasContent && !loading && !failed && !attention.failed && !feed.cursor;
  const requestFailure = request.failure;
  // A request answered elsewhere leaves the list, so its message stands above the groups.
  const outdated = requestFailure?.outdated && !declining ? requestFailure.message : null;
  const context = declining?.matchContext;

  return (
    <main ref={page} data-route-chrome="navigation" {...stylex.props(styles.page)}>
      <section {...stylex.props(styles.panel)}>
        <TopBar
          title={t('notifications.title')}
          back={{ to: '/dashboard', label: t('notifications.backHome') }}
          trailing={
            <TopBarActionLink to="/notifications/preferences">
              {t('notificationPreferences.preferencesLink')}
            </TopBarActionLink>
          }
        />
        <ChipRow
          ref={filters}
          render={<nav />}
          aria-label={t('notifications.filters.label')}
          xstyle={styles.filters}
        >
          {categories.map((key) => (
            <Chip
              key={key}
              selected={category === key}
              aria-current={category === key ? 'page' : undefined}
              onClick={() => {
                if (key === category) return;
                setChanged(true);
                setCategory(key);
                request.clearFailure();
              }}
            >
              {t(`notifications.filters.${key}`)}
            </Chip>
          ))}
        </ChipRow>
        <div {...stylex.props(styles.content)}>
          <output
            aria-live="polite"
            aria-atomic="true"
            data-announcement="unread"
            {...stylex.props(accessibilityStyles.visuallyHidden)}
          >
            {countAnnouncement}
          </output>
          <output
            aria-live="polite"
            data-announcement="answer"
            {...stylex.props(accessibilityStyles.visuallyHidden)}
          >
            {request.announcement}
          </output>
          {!feed.online && (
            <Notice tone="warning" render={<output />}>
              {t('notifications.offline')}
            </Notice>
          )}
          {feed.mutationError && (
            <Notice tone="error" role="alert">
              {t('notifications.mutationError')}
            </Notice>
          )}
          {outdated && (
            <Notice tone="warning" role="alert">
              {outdated}
            </Notice>
          )}
          {feed.error && !failed && !reported && (
            <Notice
              tone="warning"
              role="alert"
              action={
                <Button variant="secondary" size="sm" onClick={() => void feed.refresh()}>
                  {t('notifications.retry')}
                </Button>
              }
            >
              {t('notifications.stale')}
            </Notice>
          )}
          {attention.failed && !failed && !reported && (
            <Notice
              tone="warning"
              render={<output />}
              action={
                <Button variant="secondary" size="sm" onClick={() => void attention.reload()}>
                  {t('notifications.retry')}
                </Button>
              }
            >
              {t('notifications.partial')}
            </Notice>
          )}
          {failed ? (
            <LoadError
              title={t('notifications.error')}
              afterAction={changed}
              onRetry={readAll}
              headingLevel={2}
            />
          ) : loading ? (
            <NotificationsSkeleton />
          ) : (
            <>
              {attention.items.length > 0 &&
                group(
                  'needsYou',
                  t('notifications.needsYou'),
                  <>
                    <ListCard aria-labelledby="notifications-needsYou">
                      {attention.items.map((item, index) => (
                        <NotificationInboxRow
                          key={item.id}
                          {...row(item)}
                          waiting={{
                            online: feed.online,
                            busy: request.pendingId === item.id,
                            error:
                              requestFailure?.id === item.id && !declining
                                ? {
                                    message: outdated ? null : requestFailure.message,
                                    canApprove: requestFailure.canApprove
                                  }
                                : null,
                            onApprove: () => void approve(item, index),
                            onDecline: (trigger) => {
                              request.clearFailure();
                              answeredIndex.current = index;
                              declineTrigger.current = trigger;
                              setDeclining(item);
                            }
                          }}
                        />
                      ))}
                    </ListCard>
                    {attention.total > attention.items.length && (
                      <p {...stylex.props(styles.more)}>
                        {t(
                          attention.total - attention.items.length === 1
                            ? 'notifications.moreWaiting_one'
                            : 'notifications.moreWaiting_other',
                          { count: attention.total - attention.items.length }
                        )}
                      </p>
                    )}
                  </>
                )}
              {groups.map(({ key, rows }, index) =>
                group(
                  key,
                  t(`notifications.${key}`),
                  <ListCard aria-labelledby={`notifications-${key}`}>
                    {rows.map((item) => (
                      <NotificationInboxRow key={item.id} {...row(item)} />
                    ))}
                  </ListCard>,
                  index === 0 && !!feed.unreadCount ? (
                    <BaseButton
                      disabled={!feed.online || feed.mutating}
                      focusableWhenDisabled
                      onClick={() => void markAll()}
                      {...textLinkProps(styles.markAll)}
                    >
                      {t('notifications.markAllRead')}
                    </BaseButton>
                  ) : undefined
                )
              )}
              {feed.cursor && (
                <Button
                  variant="secondary"
                  disabled={!feed.online || feed.loading}
                  onClick={() => void feed.loadMore()}
                >
                  {t('notifications.loadMore')}
                </Button>
              )}
              {empty &&
                (category === 'all' ? (
                  <>
                    <EmptyState
                      icon="check-check"
                      title={t('notifications.caughtUp.title')}
                      body={t('notifications.caughtUp.body')}
                    />
                    {nextMatch && (
                      <NextUp
                        match={nextMatch}
                        asOf={feed.asOf}
                        locale={i18n.language}
                        timeZone={timeZone}
                      />
                    )}
                  </>
                ) : (
                  <p {...stylex.props(styles.empty)}>{t(`notifications.empty.${category}`)}</p>
                ))}
            </>
          )}
        </div>
      </section>
      <DeclineRequestSheet
        open={declining !== null}
        onOpenChange={(value) => {
          if (value) return;
          setDeclining(null);
          request.clearFailure();
        }}
        name={context?.requester_display_name ?? null}
        cutoff={
          context && declining?.deadlineAt
            ? dateTimeLabel(
                declining.deadlineAt,
                i18n.language,
                context.timezone,
                context.timezone !== timeZone
              )
            : null
        }
        busy={request.pendingId !== null}
        error={
          requestFailure && requestFailure.id === declining?.id ? requestFailure.message : null
        }
        canDecline={
          feed.online && !(requestFailure?.id === declining?.id && requestFailure?.outdated)
        }
        onDecline={() => void decline()}
        returnFocus={declineTrigger}
        fallbackFocus={afterDecline}
      />
    </main>
  );
}

function NextUp({
  match,
  asOf,
  locale,
  timeZone
}: {
  match: InboxNextMatch;
  asOf: string;
  locale: string;
  timeZone: string;
}) {
  const { t } = useTranslation();
  const today = daysAgo(asOf, match.starts_at, match.timezone) === 0;
  const sameDay = today && daysAgo(match.starts_at, asOf, match.timezone) === 0;
  return (
    <section aria-labelledby="notifications-next" {...stylex.props(styles.group)}>
      <SectionHeader
        id="notifications-next"
        level={2}
        title={t('notifications.nextUp.title')}
        link={<TextLink to="/matches">{t('notifications.nextUp.all')}</TextLink>}
      />
      <ListCard aria-labelledby="notifications-next">
        <ListRow
          icon="calendar-check"
          tone="green"
          title={
            sameDay
              ? t('notifications.nextUp.today', {
                  time: startTime(match.starts_at, locale, match.timezone)
                })
              : dateTimeLabel(match.starts_at, locale, match.timezone, match.timezone !== timeZone)
          }
          meta={[match.venue_name, match.court_notes].filter(Boolean).join(' · ')}
          render={<Link to="/matches/$eventId" params={{ eventId: match.event_id }} />}
        />
      </ListCard>
    </section>
  );
}
