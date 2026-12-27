import * as stylex from '@stylexjs/stylex';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { Notice } from '../../components/ui/Notice/Notice';
import { NotificationRow } from '../../components/ui/NotificationRow/NotificationRow';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { StatusIntro } from '../../components/ui/StatusIntro/StatusIntro';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import {
  getMyNotificationPreferences,
  saveMyNotificationPreferences
} from './notifications.functions';
import { blockedPlatform, PushBlockedGuide } from './PushBlockedGuide';
import type { PushStatus } from './push-controller';
import { setupStyles as styles } from './push-setup.styles';
import { preferenceSavesSettled, toPreferences } from './use-preference-saves';
import { usePushDevice } from './use-push-device';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Set by the setup screen, so settings can announce that push is on. */
    pushTurnedOn?: boolean;
  }
}

type Screen = 'setup' | 'blocked' | 'install' | 'unavailable' | 'subscriptionFailed' | 'saveFailed';

// Exhaustive, so a new PushStatus fails the type check until it gets a screen.
const SCREENS: Record<PushStatus, Screen> = {
  loading: 'setup',
  offline: 'setup',
  permissionDefault: 'setup',
  grantedNotSubscribed: 'setup',
  expired: 'setup',
  keyChanged: 'setup',
  deviceDisabled: 'setup',
  // Both leave for settings, which explains them.
  enabled: 'setup',
  cleanupFailed: 'setup',
  denied: 'blocked',
  installRequired: 'install',
  unsupported: 'unavailable',
  configUnavailable: 'unavailable',
  subscriptionFailed: 'subscriptionFailed',
  saveFailed: 'saveFailed'
};

/** Permission is granted again, so setup can go on without asking. */
const UNBLOCKED: PushStatus[] = ['grantedNotSubscribed', 'enabled', 'expired', 'keyChanged'];

const APP_ICON = '/icons/icon-192.png';
const PREVIEWS = [
  { kind: 'match_registration_promoted', time: 'previewNow' },
  { kind: 'result_review_needed', time: 'previewEarlier' }
] as const;
const INSTALL_STEPS = ['1', '2', '3'] as const;

export function PushSetupPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { controller, snapshot } = usePushDevice();
  const { status } = snapshot;
  const [working, setWorking] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  // Counts "Check again" presses that found push still blocked, so each one announces again.
  const [stillBlocked, setStillBlocked] = useState(0);
  const running = useRef(false);
  const wasBlocked = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const screen: Screen = unsaved ? 'saveFailed' : SCREENS[status];
  const shown = useRef(screen);
  const busy = working || snapshot.pending !== null;

  // The controller asks for permission as its first step, inside the user gesture that calls this.
  async function turnOn() {
    if (running.current) return;
    running.current = true;
    setWorking(true);
    setDismissed(false);
    setStillBlocked(0);
    try {
      if (controller.getSnapshot().status !== 'enabled') await controller.enable();
      const reached = controller.getSnapshot().status;
      if (reached === 'enabled') {
        // Saving sends every switch, so it starts from what is stored now.
        await preferenceSavesSettled();
        const stored = toPreferences(await getMyNotificationPreferences());
        await saveMyNotificationPreferences({ data: { ...stored, push_enabled: true } });
        await navigate({
          to: '/notifications/preferences',
          replace: true,
          state: { pushTurnedOn: true }
        });
        return;
      }
      setUnsaved(false);
      if (reached === 'permissionDefault') setDismissed(true);
    } catch {
      setUnsaved(true);
    } finally {
      running.current = false;
      setWorking(false);
    }
  }

  // Reading the permission never asks for it.
  async function checkAgain() {
    if (Notification.permission === 'denied') setStillBlocked((count) => count + 1);
    else {
      setStillBlocked(0);
      await controller.reconcile();
    }
  }

  // Follows the device: the player may unblock push elsewhere and come back.
  useEffect(() => {
    if (status === 'denied') {
      wasBlocked.current = true;
      return;
    }
    if (running.current) return;
    if (wasBlocked.current && UNBLOCKED.includes(status)) {
      wasBlocked.current = false;
      void turnOn();
    } else if (status === 'enabled' || status === 'cleanupFailed') {
      void navigate({ to: '/notifications/preferences', replace: true });
    }
    // Only a change of device state should act here.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // A new screen replaces the control that had focus, so focus goes to its heading.
  useEffect(() => {
    if (shown.current === screen) return;
    shown.current = screen;
    heading.current?.focus();
  }, [screen]);

  const toSettings = (variant: 'primary' | 'ghost', label: string) => (
    <ButtonLink to="/notifications/preferences" variant={variant}>
      {label}
    </ButtonLink>
  );
  const notNow = toSettings('ghost', t('push.setup.notNow'));
  const action = (label: string, onClick: () => void, disabled = false) => (
    <Button busy={busy} disabled={disabled} focusableWhenDisabled onClick={onClick}>
      {busy ? t('push.setup.working') : label}
    </Button>
  );

  let content: ReactNode;
  let actions: ReactNode;
  if (screen === 'blocked') {
    content = (
      <>
        <PushBlockedGuide platform={blockedPlatform()} headingRef={heading} />
        {stillBlocked > 0 && (
          <Notice key={stillBlocked} tone="warning" role="alert">
            {t('push.blocked.still')}
          </Notice>
        )}
      </>
    );
    actions = (
      <>
        {action(t('push.blocked.check'), () => void checkAgain())}
        {notNow}
      </>
    );
  } else if (screen === 'install') {
    content = (
      <>
        <StatusIntro
          icon="smartphone"
          tone="amber"
          title={t('push.install.title')}
          body={t('push.install.body')}
          headingRef={heading}
        />
        <ListCard render={<ol />}>
          {INSTALL_STEPS.map((step) => (
            <ListRow
              key={step}
              isStatic
              glyph={step}
              title={t(`push.install.steps.${step}.title`)}
              meta={t(`push.install.steps.${step}.note`)}
            />
          ))}
        </ListCard>
        <Notice tone="neutral">{t('push.inApp.untilThen')}</Notice>
      </>
    );
    actions = toSettings('primary', t('push.setup.backToSettings'));
  } else if (screen === 'unavailable') {
    content = (
      <>
        <StatusIntro
          icon="bell-off"
          tone="neutral"
          title={t('push.unavailable.title')}
          body={t('push.unavailable.body')}
          headingRef={heading}
        />
        <Notice tone="neutral">{t('push.inApp.always')}</Notice>
      </>
    );
    actions = toSettings('primary', t('push.setup.backToSettings'));
  } else if (screen === 'subscriptionFailed' || screen === 'saveFailed') {
    content = (
      <>
        <StatusIntro
          icon="triangle-alert"
          tone="amber"
          title={t('push.failed.title')}
          body={t(screen === 'saveFailed' ? 'push.failed.save' : 'push.failed.subscription')}
          headingRef={heading}
        />
        <Notice tone="neutral">{t('push.inApp.untilThen')}</Notice>
      </>
    );
    actions = (
      <>
        {action(t('push.retry'), () => void turnOn())}
        {notNow}
      </>
    );
  } else {
    content = (
      <>
        <section aria-label={t('push.setup.preview')} {...stylex.props(styles.preview)}>
          <p aria-hidden="true" {...stylex.props(styles.time)}>
            {t('push.setup.previewTime')}
          </p>
          <p aria-hidden="true" {...stylex.props(styles.date)}>
            {t('push.setup.previewDate')}
          </p>
          {PREVIEWS.map((preview) => (
            <ListCard key={preview.kind} render={<div />} xstyle={styles.push}>
              <NotificationRow
                image={APP_ICON}
                title={t(`push.titles.${preview.kind}`)}
                meta={t('push.message.matches.body')}
                time={t(`push.setup.${preview.time}`)}
                unreadLabel=""
              />
            </ListCard>
          ))}
        </section>
        <PageHeading
          title={t('push.setup.title')}
          body={t('push.setup.body')}
          headingRef={heading}
        />
        {status === 'offline' && (
          <Notice tone="warning" render={<output />}>
            {t('push.setup.offline')}
          </Notice>
        )}
        {dismissed && status === 'permissionDefault' && (
          <Notice tone="warning" role="alert">
            {t('push.setup.dismissed')}
          </Notice>
        )}
        <Notice tone="neutral">{t('push.setup.permissionNotice')}</Notice>
      </>
    );
    const waiting = status === 'loading';
    actions = (
      <>
        <Button
          busy={busy || waiting}
          disabled={status === 'offline'}
          focusableWhenDisabled
          onClick={() => void turnOn()}
        >
          {busy ? t('push.setup.working') : t('push.setup.turnOn')}
        </Button>
        {notNow}
      </>
    );
  }

  return (
    <main data-route-chrome="navigation" {...stylex.props(styles.page)}>
      <TopBar
        titleAs="p"
        title={t('notifications.title')}
        back={{ to: '/notifications/preferences', label: t('push.setup.backToSettings') }}
      />
      <div {...stylex.props(styles.content)}>{content}</div>
      <StickyActions as="footer">{actions}</StickyActions>
    </main>
  );
}
