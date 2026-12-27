import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { Notice } from '../../components/ui/Notice/Notice';
import { StatusIntro } from '../../components/ui/StatusIntro/StatusIntro';
import { detectPwaCapabilities } from '../pwa/install-state';

export type BlockedPlatform = 'ios' | 'android' | 'desktop' | 'other';

// Only chooses which wording to show; anything unrecognised gets the general steps.
export function blockedPlatform(win: Window = window): BlockedPlatform {
  if (detectPwaCapabilities(win).ios) return 'ios';
  const agent = win.navigator.userAgent;
  if (/Android/.test(agent)) return 'android';
  return /Windows|Macintosh|CrOS|X11/.test(agent) ? 'desktop' : 'other';
}

const STEPS = ['1', '2', '3'] as const;

/** Frame g6Jo2: what to change when the browser blocks push. The steps are facts, not links. */
export function PushBlockedGuide({
  platform,
  headingRef
}: {
  platform: BlockedPlatform;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const { t } = useTranslation();
  return (
    <>
      <StatusIntro
        icon="bell-off"
        tone="amber"
        title={t('push.blocked.title')}
        body={t(platform === 'ios' ? 'push.blocked.bodyIos' : 'push.blocked.body')}
        {...(headingRef && { headingRef })}
      />
      <ListCard render={<ol />}>
        {STEPS.map((step) => (
          <ListRow
            key={step}
            isStatic
            glyph={step}
            title={t(`push.blocked.steps.${platform}.${step}.title`)}
            meta={t(`push.blocked.steps.${platform}.${step}.note`)}
          />
        ))}
      </ListCard>
      <Notice tone="neutral">{t('push.inApp.untilThen')}</Notice>
    </>
  );
}
