import * as stylex from '@stylexjs/stylex';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { Notice } from '../../components/ui/Notice/Notice';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { SwitchRow } from '../../components/ui/SwitchRow/SwitchRow';
import { useHoldPageReread } from '../../lib/page-reread';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { useInstallState } from '../pwa/install-state';
import { PwaInstallPanel } from '../pwa/PwaInstallPanel';
import { preferenceStyles as styles } from './notification-preferences.styles';
import type { getMyNotificationPreferences } from './notifications.functions';
import { deviceRow } from './push-device-row';
import type { TestPushResult } from './push-test.server';
import { type PreferenceKey, toPreferences, usePreferenceSaves } from './use-preference-saves';
import { usePushDevice } from './use-push-device';
import { useTestPush } from './use-test-push';

type Category = Exclude<PreferenceKey, 'push_enabled'>;
const groups = [
  { id: 'needsYou', keys: ['push_results', 'push_requests'] },
  { id: 'goodToKnow', keys: ['push_matches', 'push_community', 'push_leagues', 'push_rankings'] }
] as const satisfies readonly { id: string; keys: readonly Category[] }[];

const testTones = {
  sent: 'success',
  tooMany: 'warning',
  expired: 'warning',
  unavailable: 'error',
  failed: 'error'
} as const satisfies Record<TestPushResult, string>;

// The browser's install offer. It stays once shown, so its outcome and focus are not lost when the
// single-use prompt is consumed. iPhone and iPad go through the setup screen instead.
function InstallOffer() {
  const install = useInstallState();
  const [offered, setOffered] = useState(false);
  if (install.canPrompt && !offered) setOffered(true);
  return offered && !install.installed && !install.ios ? <PwaInstallPanel /> : null;
}

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

export function NotificationPreferencesPage({
  initial
}: {
  initial: Awaited<ReturnType<typeof getMyNotificationPreferences>>;
}) {
  const { t } = useTranslation();
  const online = useOnline();
  const saves = usePreferenceSaves(toPreferences(initial));
  // The switches are seeded once: a new read would not show in them.
  useHoldPageReread();
  const { values } = saves;
  const { controller, snapshot } = usePushDevice();
  const navigate = useNavigate();
  const turnedOn = useRouterState({ select: (state) => state.location.state.pushTurnedOn });
  const [arrival, setArrival] = useState(false);
  const test = useTestPush(controller);
  const page = useRef<HTMLElement>(null);
  const [lastChecked, setLastChecked] = useState(false);
  const device = deviceRow(snapshot.status, values.push_enabled, lastChecked);
  if (snapshot.status !== 'loading' && device.checked !== lastChecked)
    setLastChecked(device.checked);
  const busy = snapshot.pending !== null;

  // Announced after mount: a live region only speaks what changes inside it.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setArrival(turnedOn === true));
    return () => cancelAnimationFrame(frame);
  }, [turnedOn]);

  // A retry button leaves with its message, so focus goes to the switch it was about.
  const focusSetting = (key: PreferenceKey) =>
    page.current?.querySelector<HTMLElement>(`[data-setting="${key}"] [role="switch"]`)?.focus();

  // The controller asks for permission as its first step, inside this user gesture.
  async function turnOn() {
    if (controller.getSnapshot().status !== 'enabled') await controller.enable();
    // The account only wants push once this device can really receive it.
    if (controller.getSnapshot().status === 'enabled' && !values.push_enabled)
      saves.change({ push_enabled: true });
  }

  async function sendTest() {
    // The row leaves with an expired device, so focus goes to the switch first.
    if ((await test.send()) === 'expired') focusSetting('push_enabled');
  }
  const testMessage = test.result && t(`push.test.${test.result}`);

  function retryDevice() {
    focusSetting('push_enabled');
    if (device.retry === 'enable') void turnOn();
    else if (device.retry === 'disable') void controller.disableDevice();
    else void controller.reconcile();
  }

  // One message, under the card of the first switch that went back.
  const failed = (
    ['push_enabled', ...groups.flatMap((group) => group.keys)] satisfies PreferenceKey[]
  ).find((key) => key in saves.failed);
  const saveFailure = (keys: readonly PreferenceKey[]) => {
    if (!failed || !keys.includes(failed)) return null;
    return (
      <Notice
        tone="error"
        role="alert"
        action={
          <Button
            variant="secondary"
            size="sm"
            disabled={!online}
            onClick={() => {
              focusSetting(failed);
              saves.retry();
            }}
          >
            {t('notificationPreferences.retry')}
          </Button>
        }
      >
        {t('notificationPreferences.error')}
      </Notice>
    );
  };

  return (
    <main ref={page} data-route-chrome="navigation" {...stylex.props(styles.page)}>
      <section {...stylex.props(styles.panel)}>
        <TopBar
          title={t('notificationPreferences.title')}
          back={{ to: '/notifications', label: t('notificationPreferences.back') }}
        />
        <div {...stylex.props(styles.content)}>
          {!online && (
            <Notice tone="warning" render={<output />}>
              {t('notificationPreferences.offline')}
            </Notice>
          )}
          <div {...stylex.props(styles.group)}>
            <ListCard>
              <div key="push_enabled" data-setting="push_enabled">
                <SwitchRow
                  icon="bell-ring"
                  title={t('notificationPreferences.device')}
                  meta={t(`push.state.${device.reason}`)}
                  checked={device.checked}
                  disabled={!online || device.disabled}
                  saving={busy || saves.saving.includes('push_enabled')}
                  onCheckedChange={(checked) => {
                    test.clear();
                    if (!checked) void controller.disableDevice();
                    else if (device.setup) void navigate({ to: '/notifications/push' });
                    else void turnOn();
                  }}
                />
              </div>
              {device.checked && (
                <ListRow
                  key="test"
                  icon="send"
                  title={t('push.test.title')}
                  meta={t(test.sending ? 'push.test.sending' : 'push.test.meta')}
                  render={
                    <button
                      type="button"
                      aria-label={t('push.test.title')}
                      aria-busy={test.sending || undefined}
                      aria-disabled={!online || test.sending || undefined}
                      onClick={() => {
                        if (online) void sendTest();
                      }}
                    />
                  }
                />
              )}
            </ListCard>
            <output {...stylex.props(accessibilityStyles.visuallyHidden)}>{testMessage}</output>
            {test.result && (
              <Notice
                tone={testTones[test.result]}
                action={
                  test.result === 'expired' && (
                    <ButtonLink to="/notifications/push" variant="secondary" size="sm">
                      {t('push.test.setUpAgain')}
                    </ButtonLink>
                  )
                }
              >
                {testMessage}
              </Notice>
            )}
            {/* The meta line only describes the switch; a change of state is announced here. */}
            <output {...stylex.props(accessibilityStyles.visuallyHidden)}>
              {device.reason === 'ready' || device.reason === 'loading'
                ? ''
                : t(`push.state.${device.reason}`)}
            </output>
            {device.retry && (
              <Button variant="secondary" size="sm" disabled={busy} onClick={retryDevice}>
                {t('push.retry')}
              </Button>
            )}
            {saveFailure(['push_enabled'])}
            {snapshot.otherDevices > 0 && (
              <p {...stylex.props(styles.note)}>
                {t('push.otherDevices', { count: snapshot.otherDevices })}
              </p>
            )}
            {!device.checked && snapshot.status !== 'loading' && (
              <p {...stylex.props(styles.note)}>{t('notificationPreferences.appliesWhenOn')}</p>
            )}
          </div>
          {groups.map((group) => (
            <section
              key={group.id}
              aria-labelledby={`preferences-${group.id}`}
              {...stylex.props(styles.group)}
            >
              <SectionHeader
                id={`preferences-${group.id}`}
                level={2}
                title={t(`notificationPreferences.${group.id}`)}
              />
              <ListCard aria-labelledby={`preferences-${group.id}`}>
                {group.keys.map((key) => {
                  const name = key.slice('push_'.length);
                  return (
                    <div key={key} data-setting={key}>
                      <SwitchRow
                        title={t(`notificationPreferences.categories.${name}`)}
                        meta={t(`notificationPreferences.categoryHelp.${name}`)}
                        checked={values[key]}
                        disabled={!online}
                        saving={saves.saving.includes(key)}
                        onCheckedChange={(checked) => saves.change({ [key]: checked })}
                      />
                    </div>
                  );
                })}
              </ListCard>
              {saveFailure(group.keys)}
            </section>
          ))}
          <p {...stylex.props(styles.footer)}>{t('notificationPreferences.footer')}</p>
          <InstallOffer />
          <output {...stylex.props(accessibilityStyles.visuallyHidden)}>
            {saves.saved ? t('notificationPreferences.saved') : arrival ? t('push.setup.done') : ''}
          </output>
        </div>
      </section>
    </main>
  );
}
