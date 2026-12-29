import { describe, expect, it } from 'vitest';
import { createI18n, resolveLocale } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import pt from '../src/locales/pt-BR/translation.json';

function getTranslationKeyPaths(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object') {
    return prefix ? [prefix] : [];
  }

  return Object.entries(value).flatMap(([key, child]) =>
    getTranslationKeyPaths(child, prefix ? `${prefix}.${key}` : key)
  );
}

function getKeyDiff(expected: unknown, actual: unknown) {
  const expectedKeys = getTranslationKeyPaths(expected).sort();
  const actualKeys = getTranslationKeyPaths(actual).sort();
  const expectedKeySet = new Set(expectedKeys);
  const actualKeySet = new Set(actualKeys);

  return {
    missing: expectedKeys.filter((key) => !actualKeySet.has(key)),
    extra: actualKeys.filter((key) => !expectedKeySet.has(key))
  };
}

function getCopyContracts(value: unknown, prefix = ''): Record<string, string[]> {
  if (typeof value === 'string') {
    return {
      [prefix]: [...value.matchAll(/\{\{\s*(-?\s*[^{}]+?)\s*\}\}/g)]
        .map((match) => match[1]!.trim())
        .sort()
    };
  }
  if (!value || typeof value !== 'object') return {};
  return Object.assign(
    {},
    ...Object.entries(value).map(([key, child]) =>
      getCopyContracts(child, prefix ? `${prefix}.${key}` : key)
    )
  );
}

function getPluralContracts(value: unknown) {
  const families: Record<string, string[]> = {};
  for (const key of getTranslationKeyPaths(value)) {
    const match = /^(.*)_(zero|one|two|few|many|other)$/.exec(key);
    if (match) (families[match[1]!] ??= []).push(match[2]!);
  }
  return Object.fromEntries(Object.entries(families).map(([key, forms]) => [key, forms.sort()]));
}

describe('localized SSR resources', () => {
  it('contains the complete match UI key contract in every locale', () => {
    const required = [
      'matches.title',
      'matches.subtitle',
      'matches.navigationLabel',
      'matches.create',
      'matches.back',
      'matches.loading',
      'matches.error',
      'matches.retry',
      'matches.unavailable',
      'matches.offline',
      'matches.stale',
      'matches.loadMore',
      'matches.tabs.available',
      'matches.tabs.my',
      'matches.tabs.past',
      'matches.empty.available',
      'matches.empty.my',
      'matches.empty.past',
      'matches.type.competitive',
      'matches.type.friendly',
      'matches.visibility.community_open',
      'matches.visibility.invite_only',
      'matches.teamMode.PREDEFINED_TEAMS',
      'matches.teamMode.POST_MATCH_TEAMS',
      'matches.badges.reserve',
      'matches.badges.invited',
      'matches.badges.resultActionRequired',
      'matches.counts.playing_one',
      'matches.counts.playing_other',
      'matches.counts.reserve_one',
      'matches.counts.reserve_other',
      'matches.counts.groups_one',
      'matches.counts.groups_other',
      'matches.counts.moreNeeded_one',
      'matches.counts.moreNeeded_other',
      'matches.card.creator',
      'matches.card.approximateLevel',
      'matches.card.levelRange',
      'matches.card.noLevelRestriction',
      'matches.card.maximum',
      'matches.card.notes',
      'matches.card.pricePerPlayer',
      'matches.card.photoAlt',
      'matches.detail.viewCourtLocationFor',
      'matches.detail.visibility.community_open',
      'matches.detail.visibility.invite_only',
      ...[
        'accepted',
        'declined',
        'expired',
        'closed',
        'started',
        'cancelled',
        'result_protected'
      ].map((variant) => `matches.detail.statusTitles.${variant}`),
      'languageNames.en',
      'languageNames.pt-BR',
      'languageNames.es',
      'matches.detail.startedToday',
      'matches.detail.yourGroup',
      'matches.detail.action.started',
      'matches.detail.registrationClosed',
      'matches.detail.guestApprovalRequired',
      'matches.detail.outOfRangeApprovalRequired',
      'matches.detail.share',
      'matches.detail.copied',
      'matches.detail.copyFailed',
      'matches.detail.shareShort'
    ];
    for (const locale of [en, pt, es]) {
      const paths = new Set(getTranslationKeyPaths(locale));
      expect(required.filter((key) => !paths.has(key))).toEqual([]);
    }
  });
  it('maps supported language variants and falls back to English', () => {
    expect(resolveLocale('pt-PT')).toBe('pt-BR');
    expect(resolveLocale('es-MX')).toBe('es');
    expect(resolveLocale('fr')).toBe('en');
    expect(resolveLocale()).toBe('en');
  });

  it('keeps concurrently created request instances isolated per locale', async () => {
    const instances = (['en', 'pt-BR', 'es', 'pt-BR', 'en'] as const).map((locale) =>
      createI18n(locale)
    );
    await Promise.resolve();
    const copy = instances.map((instance) => instance.t('leagues.errors.LEAGUE_OFFLINE'));
    expect(copy).toEqual([
      en.leagues.errors.LEAGUE_OFFLINE,
      pt.leagues.errors.LEAGUE_OFFLINE,
      es.leagues.errors.LEAGUE_OFFLINE,
      pt.leagues.errors.LEAGUE_OFFLINE,
      en.leagues.errors.LEAGUE_OFFLINE
    ]);
    expect(new Set(instances).size).toBe(instances.length);
  });

  it('translates every connectivity-guard message in all locales', () => {
    for (const locale of [en, pt, es]) {
      expect(locale.leagues.errors.LEAGUE_OFFLINE).toBeTruthy();
      expect(locale.leagues.errors.LEAGUE_UNCONFIRMED).toBeTruthy();
      expect(locale.matches.corrections.repair.retryErrors.offline).toBeTruthy();
      expect(locale.matches.corrections.repair.retryErrors.unconfirmed).toBeTruthy();
    }
  });

  it('uses one queue term and agrees in gender on match detail', () => {
    const portuguese = pt.matches.detail;
    expect(portuguese.competitive).toBe('competitiva');
    const { insight, action } = portuguese;
    for (const text of [insight.queue_one, insight.queue_other, insight.queueEmpty])
      expect(text).toMatch(/^Lotada\./);
    for (const text of [insight.queueEmpty, action.joinReserve])
      expect(text).toContain('fila de reserva');
    const spanish = es.matches.detail;
    for (const text of [spanish.insight.queueEmpty, spanish.action.joinReserve])
      expect(text).toContain('cola de reserva');
  });

  it('calls a join request "solicitação" on the organizer\'s own card in pt-BR', () => {
    const { ownPendingTitle, reviewRequest } = pt.matchRegistration.place;
    expect(ownPendingTitle).toBe('Sua solicitação precisa da sua aprovação');
    expect(reviewRequest).toBe('Revisar solicitações');
  });

  it('keeps all locale translation keys in sync', () => {
    const locales = [
      { locale: 'pt-BR', translations: pt },
      { locale: 'es', translations: es }
    ];

    for (const { locale, translations } of locales) {
      const diff = getKeyDiff(en, translations);
      expect(
        diff,
        `${locale} locale key mismatch: missing [${diff.missing.join(', ')}], extra [${diff.extra.join(', ')}]`
      ).toEqual({ missing: [], extra: [] });
    }

    expect(createI18n('es').t('title')).toBe(es.title);
  });

  it('detects missing keys in nested namespaces', () => {
    const onboardingWithoutTitle = Object.fromEntries(
      Object.entries(en.onboarding).filter(([key]) => key !== 'title')
    );
    const incompleteLocale = { ...en, onboarding: onboardingWithoutTitle };

    expect(getKeyDiff(en, incompleteLocale)).toEqual({
      missing: ['onboarding.title'],
      extra: []
    });
  });

  it('keeps recursive interpolation and plural contracts identical in all locales', () => {
    for (const [locale, translations] of [
      ['pt-BR', pt],
      ['es', es]
    ] as const) {
      expect(getCopyContracts(translations), `${locale} interpolation contract`).toEqual(
        getCopyContracts(en)
      );
      expect(getPluralContracts(translations), `${locale} plural contract`).toEqual(
        getPluralContracts(en)
      );
    }
  });

  it('detects missing result errors and nested outcome/state keys', () => {
    const results = en.matches.results;
    for (const namespace of [
      'errors',
      'outcome',
      'outcomeHelper',
      'steps',
      'teams',
      'setState'
    ] as const) {
      for (const key of Object.keys(results[namespace])) {
        const changed = {
          ...en,
          matches: {
            ...en.matches,
            results: {
              ...results,
              [namespace]: Object.fromEntries(
                Object.entries(results[namespace]).filter(([name]) => name !== key)
              )
            }
          }
        };
        expect(getKeyDiff(en, changed)).toEqual({
          missing: [`matches.results.${namespace}.${key}`],
          extra: []
        });
      }
    }
    expect(
      getCopyContracts({ matches: { results: { setError: '{{number}} {{side}}' } } })
    ).not.toEqual(getCopyContracts({ matches: { results: { setError: '{{number}} {{team}}' } } }));
  });

  it('detects nested interpolation drift and missing plural variants', () => {
    const expected = {
      matches: { required_one: '{{count}} {{name}}', required_other: '{{count}}' }
    };
    const changed = { matches: { required_one: '{{count}} {{player}}' } };
    expect(getCopyContracts(changed)).not.toEqual(getCopyContracts(expected));
    expect(getPluralContracts(changed)).not.toEqual(getPluralContracts(expected));
    expect(getCopyContracts({ label: '{{name}} / {{count}}' })).toEqual(
      getCopyContracts({ label: '{{count}} / {{name}}' })
    );
  });
});
