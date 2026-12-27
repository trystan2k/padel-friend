import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Button } from '../../components/ui/Button/Button';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { Notice } from '../../components/ui/Notice/Notice';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { SwitchRow } from '../../components/ui/SwitchRow/SwitchRow';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { PwaInstallPanel } from '../pwa/PwaInstallPanel';
import { preferenceStyles as styles } from './notification-preferences.styles';
import type { getMyNotificationPreferences } from './notifications.functions';
import { deviceRow } from './push-device-row';
import { type PreferenceKey, type Preferences, usePreferenceSaves } from './use-preference-saves';
import { usePushDevice } from './use-push-device';

type Category = Exclude<PreferenceKey, 'push_enabled'>;
const groups = [
  { id: 'needsYou', keys: ['push_results', 'push_requests'] },
  { id: 'goodToKnow', keys: ['push_matches', 'push_community', 'push_leagues', 'push_rankings'] }
] as const satisfies readonly { id: string; keys: readonly Category[] }[];
const defaults: Preferences = {
  push_enabled: false,
  push_community: true,
  push_matches: true,
  push_results: true,
  push_rankings: true,
  push_leagues: true,
  push_requests: true
};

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
  const saves = usePreferenceSaves(
    initial
      ? {
          push_enabled: initial.push_enabled,
          push_community: initial.push_community,
          push_matches: initial.push_matches,
          push_results: initial.push_results,
          push_rankings: initial.push_rankings,
          push_leagues: initial.push_leagues,
          push_requests: initial.push_requests
        }
      : defaults
  );
  const { values } = saves;
  const { controller, snapshot } = usePushDevice();
  const [installShown, setInstallShown] = useState(false);
  const page = useRef<HTMLElement>(null);
  const device = deviceRow(snapshot.status, values.push_enabled);
  const busy = snapshot.pending !== null;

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

  // PAF-283 replaces this with the setup screen; until then the steps stay on this page.
  function setUp() {
    if (snapshot.status === 'installRequired') setInstallShown(true);
    else void turnOn();
  }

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
                    if (!checked) void controller.disableDevice();
                    else if (device.setup) setUp();
                    else void turnOn();
                  }}
                />
              </div>
            </ListCard>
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
            {installShown && snapshot.status === 'installRequired' && <PwaInstallPanel />}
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
          <output {...stylex.props(accessibilityStyles.visuallyHidden)}>
            {saves.saved ? t('notificationPreferences.saved') : ''}
          </output>
        </div>
      </section>
    </main>
  );
}
