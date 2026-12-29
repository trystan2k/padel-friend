import { dateTimeLabel, dueLabel } from '../home/home-format';
import {
  matchRegistrationGroup,
  matchRegistrationReservePosition
} from '../matches/match-registration-model';
import type { NotificationDto } from './notification-model';
import {
  notificationDisplayKind,
  notificationRosterPosition,
  waitsForGroup,
  type MatchNotificationContext,
  type ResultNotificationContext
} from './notification-target';

type Translate = (key: string, options?: Record<string, unknown>) => string;

type RowTextContext = { t: Translate; locale: string; timeZone: string };

export type NotificationRowText = { title: string; meta?: string };

const line = (...parts: (string | null | undefined | false)[]) =>
  parts.filter(Boolean).join(' · ') || undefined;

function matchWhen(context: MatchNotificationContext, { locale, timeZone }: RowTextContext) {
  return dateTimeLabel(
    context.scheduled_at,
    locale,
    context.timezone,
    context.timezone !== timeZone
  );
}

/** The caller's place as it is now; null when the context cannot tell. */
function placeLabel(context: MatchNotificationContext, { t }: RowTextContext): string | null {
  const order = notificationRosterPosition(context);
  if (context.caller_participation === 'playing') {
    const group = matchRegistrationGroup(order);
    return group === null ? null : t('notifications.row.playingGroup', { group });
  }
  if (waitsForGroup(context)) return t('notifications.row.groupFilling');
  if (context.caller_participation === 'reserve') {
    const position = matchRegistrationReservePosition(order, context.playing_count);
    return position === null ? null : t('notifications.row.reserveNumber', { position });
  }
  return null;
}

function requestText(context: MatchNotificationContext, text: RowTextContext): NotificationRowText {
  const { t } = text;
  const name = context.requester_display_name;
  const answered =
    context.registration_status && context.registration_status !== 'pending'
      ? context.registration_status
      : null;
  return {
    title: name
      ? t(answered ? 'notifications.row.askedPlace' : 'notifications.row.wantsPlace', { name })
      : t('notifications.kinds.match_registration_requested'),
    meta: line(
      answered && t(`notifications.row.status.${answered}`),
      context.venue,
      matchWhen(context, text)
    )
  };
}

function matchText(
  kind: string,
  context: MatchNotificationContext,
  title: string,
  text: RowTextContext
): NotificationRowText {
  if (kind === 'match_registration_requested') return requestText(context, text);
  const where = line(context.venue, matchWhen(context, text));
  const placed =
    kind === 'match_registration_approved' ||
    kind === 'match_registration_playing' ||
    kind === 'match_registration_promoted' ||
    kind === 'match_registration_quartet_complete' ||
    // A reserve notice is titled after the caller's place now; one who left has none to show.
    (kind === 'match_registration_reserve' &&
      (context.caller_participation === 'reserve' || context.caller_participation === 'playing'));
  const place = placed ? placeLabel(context, text) : null;
  if (kind === 'match_registration_playing' && place) return { title: place, meta: where };
  return { title, meta: line(place, where) };
}

function resultText(
  kind: string,
  context: ResultNotificationContext,
  title: string,
  { t, locale, timeZone }: RowTextContext
): NotificationRowText {
  const when = dateTimeLabel(
    context.starts_at,
    locale,
    context.timezone,
    context.timezone !== timeZone
  );
  if (!context.score) return { title, meta: line(context.venue, when) };
  if (kind !== 'result_review_needed' && kind !== 'result_deadline_reminder')
    return { title, meta: line(context.score, context.venue, when) };
  return {
    title,
    meta: line(
      t('notifications.row.scoreFrom', {
        score: context.score,
        name: context.submitted_by_name ?? t('matches.results.unknownPlayer')
      }),
      context.review_deadline_at &&
        t('notifications.row.due', {
          when: dueLabel(
            context.review_deadline_at,
            locale,
            context.timezone,
            context.timezone !== timeZone
          )
        })
    )
  };
}

/** One title and one detail line, built from stored fields only: never a cause or an author. */
export function notificationRowText(
  item: NotificationDto,
  text: RowTextContext
): NotificationRowText {
  const { t } = text;
  const title = t(`notifications.kinds.${notificationDisplayKind(item.kind, item.matchContext)}`, {
    defaultValue: t('notifications.generic')
  });
  if (item.matchContext) return matchText(item.kind, item.matchContext, title, text);
  if (item.resultContext) return resultText(item.kind, item.resultContext, title, text);
  if (item.kind === 'rating_changed') return { title, meta: t('notifications.row.seeLevel') };
  if (item.category === 'matches') return { title, meta: t('notifications.match.unavailable') };
  return { title };
}
