import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { detailStyles as d } from './notification-detail.styles';

/** Type tile, received time and the read chip (frames dkFFb unread / Z0gRd-style read twins). */
export function NotificationDetailMeta({
  symbol,
  receivedAt,
  read
}: {
  symbol: string;
  receivedAt: string | null;
  read: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div {...stylex.props(d.meta)}>
      <span aria-hidden="true" {...stylex.props(d.tile)}>
        {symbol}
      </span>
      <p {...stylex.props(d.received)}>{receivedAt}</p>
      <span {...stylex.props(d.chip, read ? d.chipMuted : d.chipGreen)}>
        {read ? (
          t('notifications.readRow')
        ) : (
          <>
            <span aria-hidden="true">●</span>
            {t('notifications.unreadRow')}
          </>
        )}
      </span>
    </div>
  );
}

/** Label on the left, bold value on the right (the frames' outcome rows). */
export function NotificationDetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <p {...stylex.props(d.row)}>
      <span {...stylex.props(d.label)}>{label}</span>
      <span {...stylex.props(d.value)}>{value}</span>
    </p>
  );
}
