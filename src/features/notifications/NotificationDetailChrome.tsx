import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { detailStyles as d } from './notification-detail.styles';

/** Layout shared by every notification detail: top bar, blocks and the sticky action bar. */
export function NotificationDetailShell({
  status,
  actions,
  children,
  communityInvitation
}: {
  /** Live regions and alerts between the bar and the content. */
  status: ReactNode;
  /** Primary button first, then the ghost one; no bar without any. */
  actions?: ReactNode;
  children: ReactNode;
  communityInvitation?: string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <main
      {...stylex.props(d.page)}
      data-route-chrome="navigation"
      data-community-invitation={communityInvitation}
    >
      <TopBar
        titleAs="p"
        title={t('notifications.title')}
        back={{ to: '/notifications', label: t('notifications.back') }}
      />
      <div {...stylex.props(d.status)}>{status}</div>
      <section {...stylex.props(d.content)}>{children}</section>
      {actions && <StickyActions as="footer">{actions}</StickyActions>}
    </main>
  );
}

/** Label on the left, bold value on the right. */
export function NotificationDetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <p {...stylex.props(d.row)}>
      <span {...stylex.props(d.label)}>{label}</span>
      <span {...stylex.props(d.value)}>{value}</span>
    </p>
  );
}
