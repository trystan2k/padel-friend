import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../components/ui/Icon/Icon';
import { IconButtonLink } from '../../components/ui/IconButton/IconButtonLink';
import { notificationBadge } from './notification-model';
import { styles } from './notifications.styles';

/**
 * The unread count comes from the page's loader, which the page reads again on return: the badge
 * reads nothing of its own.
 */
export function NotificationBadge({
  count,
  size
}: {
  count: number | null;
  /** `sm` is the 44px header control. */
  size?: 'sm';
}) {
  const { t } = useTranslation();
  const previous = useRef(count);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    if (previous.current !== count && count !== null) {
      setAnnouncement(
        t(count === 1 ? 'notifications.badge_one' : 'notifications.badge_other', { count })
      );
    }
    previous.current = count;
  }, [count, t]);

  const badge = notificationBadge(count, t);
  return (
    <>
      <IconButtonLink
        to="/notifications"
        label={badge.label}
        icon={<Icon name="bell" />}
        // The frames draw no badge with nothing unread; the label still says so.
        badge={count === 0 ? null : badge.visual}
        size={size}
      />
      <span {...stylex.props(styles.visuallyHidden)} aria-live="polite">
        {announcement}
      </span>
    </>
  );
}
