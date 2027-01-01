import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { ButtonAnchor } from '../../components/ui/Button/ButtonLink';
import { Notice } from '../../components/ui/Notice/Notice';
import { NotificationRow } from '../../components/ui/NotificationRow/NotificationRow';
import { centerStyles as styles } from './notification-center.styles';
import type { NotificationDto } from './notification-model';
import { notificationPresentation } from './notification-presentation';
import { notificationRowText } from './notification-row-text';
import {
  notificationDisplayKind,
  notificationMatchHref,
  notificationResultHref
} from './notification-target';
import { fullTime, shortTime } from './notification-time';

type NotificationInboxRowProps = {
  item: NotificationDto;
  asOf: string;
  timeZone: string;
  onOpen: () => void;
  /** In "Needs you": the row carries its answer buttons. */
  waiting?: {
    online: boolean;
    /** Its answer is being saved. */
    busy: boolean;
    /** Why the answer did not go through, and whether approving is still possible. */
    /** No `message` when the page already says it above the groups. */
    error: { message: string | null; canApprove: boolean } | null;
    onApprove: () => void;
    onDecline: (trigger: HTMLElement) => void;
  };
};

export function NotificationInboxRow({
  item,
  asOf,
  timeZone,
  onOpen,
  waiting
}: NotificationInboxRowProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const { icon, tone, action } = notificationPresentation(
    notificationDisplayKind(item.kind, item.matchContext),
    waiting !== undefined
  );
  const { title, meta } = notificationRowText(item, { t, locale, timeZone });
  const match = item.matchContext;
  const href = item.resultContext
    ? notificationResultHref(item.resultContext)
    : match
      ? notificationMatchHref(item.kind, match.match_event_id)
      : null;
  const link =
    href === null ? (
      <Link
        to="/notifications/$notificationId"
        params={{ notificationId: item.id }}
        onClick={onOpen}
      />
    ) : (
      // The row replaces the content; this only names the anchor for the linter.
      <a href={href} onClick={onOpen}>
        {title}
      </a>
    );

  const actions = () => {
    if (!waiting || !action) return undefined;
    if (action === 'decide' && match?.can_decide && match.registration_attempt_id) {
      const { online, busy, error } = waiting;
      return [
        <Button
          key="decline"
          variant="secondary"
          busy={busy}
          disabled={!online}
          focusableWhenDisabled
          onClick={(event) => waiting.onDecline(event.currentTarget)}
        >
          {t('notifications.actions.decline')}
        </Button>,
        <Button
          key="approve"
          busy={busy}
          disabled={!online || error?.canApprove === false}
          focusableWhenDisabled
          onClick={waiting.onApprove}
        >
          {t('notifications.actions.approve')}
        </Button>
      ];
    }
    const label = t(`notifications.actions.${action === 'decide' ? 'openMatch' : action}`);
    if (!waiting.online)
      return (
        <Button key="open" disabled>
          {label}
        </Button>
      );
    return href === null ? (
      <ButtonLink
        key="open"
        to="/notifications/$notificationId"
        params={{ notificationId: item.id }}
        onClick={onOpen}
      >
        {label}
      </ButtonLink>
    ) : (
      <ButtonAnchor key="open" href={href} onClick={onOpen}>
        {label}
      </ButtonAnchor>
    );
  };
  const buttons = actions();

  return (
    <div data-notification-id={item.id}>
      <NotificationRow
        title={title}
        {...(meta && { meta })}
        time={
          <time dateTime={item.created_at}>
            <span aria-hidden="true">{shortTime(item.created_at, asOf, locale, timeZone)}</span>
            <span {...stylex.props(accessibilityStyles.visuallyHidden)}>
              {fullTime(item.created_at, locale, timeZone)}
            </span>
          </time>
        }
        unread={!item.read_at}
        unreadLabel={t('notifications.unreadRow')}
        render={link}
        {...(buttons && { actions: buttons })}
        {...(item.kind === 'match_registration_requested' && match
          ? { avatar: { name: match.requester_display_name ?? null } }
          : { icon, tone })}
      />
      {waiting?.error?.message && (
        <div {...stylex.props(styles.rowMessage)}>
          <Notice tone="error" role="alert">
            {waiting.error.message}
          </Notice>
        </div>
      )}
    </div>
  );
}
