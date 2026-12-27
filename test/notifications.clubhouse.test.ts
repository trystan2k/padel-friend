import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  NOTIFICATION_PRESENTATION,
  notificationPresentation
} from '../src/features/notifications/notification-presentation';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import ptBr from '../src/locales/pt-BR/translation.json';

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const source = (path: string) => read(`../src/${path}`).toString('utf8');

describe('notification Clubhouse references', () => {
  it('maps the D1 detail and level-review outcome to their approved frames', () => {
    for (const file of ['NotificationDetailPage', 'NotificationLevelReviewOutcome']) {
      const text = source(`features/notifications/${file}.tsx`);
      expect(text).not.toContain('notification-center.styles');
      expect(text).not.toContain('appearance="feed"');
    }
    expect(source('features/notifications/NotificationLevelReviewOutcome.tsx')).toContain(
      "from './notification-detail.styles'"
    );
  });
});

describe('notification presentation', () => {
  it.each(Object.keys(en.notifications.kinds))('gives %s an icon and readable text', (kind) => {
    expect(Object.hasOwn(NOTIFICATION_PRESENTATION, kind)).toBe(true);
    for (const copy of [en, es, ptBr])
      expect(Reflect.get(copy.notifications.kinds, kind)).toMatch(/^\p{Lu}/u);
  });

  it('turns an open invitation amber and falls back for a new kind', () => {
    expect(notificationPresentation('community_invitation').tone).toBe('neutral');
    expect(notificationPresentation('community_invitation', true).tone).toBe('amber');
    expect(notificationPresentation('future_kind')).toMatchObject({
      icon: 'bell',
      tone: 'neutral'
    });
  });

  it.each([
    ['en', en],
    ['pt-BR', ptBr],
    ['es', es]
  ] as const)('includes readable settings and unread labels in %s', (_locale, copy) => {
    const prefs = copy.notificationPreferences;
    expect(Object.keys(prefs.categoryHelp)).toEqual(Object.keys(prefs.categories));
    for (const label of [
      copy.notifications.backHome,
      copy.notifications.unreadRow,
      copy.notifications.markAllRead,
      prefs.preferencesLink,
      prefs.title,
      prefs.footer,
      ...Object.values(prefs.categoryHelp)
    ]) {
      expect(label).toMatch(/^\p{Lu}/u);
      expect(label).not.toBe(label.toUpperCase());
    }
  });
});

describe('notification copy', () => {
  it.each(['en', 'es', 'pt-BR'])('says "Needs you" one way in %s', (locale) => {
    const messages = JSON.parse(readFileSync(`src/locales/${locale}/translation.json`, 'utf8'));
    expect(messages.notificationPreferences.needsYou).toBe(messages.notifications.needsYou);
  });

  it('keeps the pt-BR settings link short enough for the top bar', () => {
    const messages = JSON.parse(readFileSync('src/locales/pt-BR/translation.json', 'utf8'));
    expect(messages.notificationPreferences.preferencesLink).toBe('Ajustes');
  });
});
