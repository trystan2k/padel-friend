import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { GlyphTile, type GlyphTileTone } from '../../components/ui/GlyphTile/GlyphTile';
import type { IconName } from '../../components/ui/Icon/Icon';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { detailStyles as d } from './notification-detail.styles';
import { fullTime, receivedTime } from './notification-time';

/**
 * Frame BjCo2: type tile, received time and read pill over the page title and body. The tile is
 * green, or the kind's own red or amber, while unread and neutral once read. The pill keeps a
 * fixed slot, so turning "Read" moves nothing.
 */
export function NotificationHeading({
  icon,
  tone,
  read,
  receivedAt,
  timeZone,
  title,
  body
}: {
  icon: IconName;
  /** The kind's tone, as in the inbox. */
  tone: GlyphTileTone;
  read: boolean;
  receivedAt?: string | null | undefined;
  /** The viewer's community zone; without one the time is shown in UTC and says so. */
  timeZone?: string | null | undefined;
  title: ReactNode;
  body?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const unreadTone = tone === 'neutral' ? 'green' : tone;
  return (
    <div {...stylex.props(d.heading)}>
      <div {...stylex.props(d.meta)}>
        <GlyphTile size="lg" icon={icon} tone={read ? 'neutral' : unreadTone} />
        <p {...stylex.props(d.received)}>
          {receivedAt && !Number.isNaN(Date.parse(receivedAt)) && (
            <time
              dateTime={receivedAt}
              aria-label={fullTime(receivedAt, i18n.language, timeZone ?? 'UTC')}
            >
              {receivedTime(receivedAt, i18n.language, timeZone)}
            </time>
          )}
        </p>
        <span {...stylex.props(d.pillSlot)}>
          <StatusBadge tone={read ? 'neutral' : 'positive'} icon={read ? 'mail-open' : 'mail'}>
            {t(read ? 'notifications.readRow' : 'notifications.unreadRow')}
          </StatusBadge>
        </span>
      </div>
      <h1 {...stylex.props(d.title)}>{title}</h1>
      {body && <p {...stylex.props(d.body)}>{body}</p>}
    </div>
  );
}
