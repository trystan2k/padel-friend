import type { PushStatus } from './push-controller';

export type DeviceRow = {
  checked: boolean;
  disabled: boolean;
  /** What turning the switch on has to do first: nothing, or the setup steps. */
  setup: boolean;
  /** `push.state.*` key of the row's meta line. */
  reason: PushStatus | 'ready';
  retry: 'enable' | 'disable' | 'reconcile' | null;
};

const off = (reason: DeviceRow['reason'], extra: Partial<DeviceRow> = {}): DeviceRow => ({
  checked: false,
  disabled: false,
  setup: false,
  reason,
  retry: null,
  ...extra
});

const ROWS: Record<PushStatus, DeviceRow> = {
  loading: off('loading', { disabled: true }),
  configUnavailable: off('configUnavailable', { disabled: true, retry: 'reconcile' }),
  unsupported: off('unsupported', { disabled: true }),
  installRequired: off('installRequired', { setup: true }),
  offline: off('offline', { disabled: true }),
  permissionDefault: off('ready', { setup: true }),
  // Only the browser can unblock it: the switch opens the guide.
  denied: off('denied', { setup: true }),
  grantedNotSubscribed: off('ready'),
  enabled: off('ready'),
  expired: off('expired'),
  keyChanged: off('keyChanged'),
  subscriptionFailed: off('subscriptionFailed', { retry: 'enable' }),
  saveFailed: off('saveFailed', { retry: 'enable' }),
  // This device may or may not still receive push: never claim it is on, only offer to finish.
  cleanupFailed: off('cleanupFailed', { disabled: true, retry: 'disable' }),
  deviceDisabled: off('deviceDisabled')
};

/**
 * The switch is on only when this device is registered and the account wants push. Offline cannot
 * check that, so it keeps showing `lastChecked`, the last value this screen knew.
 */
export function deviceRow(
  status: PushStatus,
  pushEnabled: boolean,
  lastChecked = false
): DeviceRow {
  const row = ROWS[status];
  if (status === 'offline') return { ...row, checked: lastChecked };
  return status === 'enabled' ? { ...row, checked: pushEnabled } : row;
}
