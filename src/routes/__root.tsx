import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState
} from '@tanstack/react-router';
import { I18nextProvider } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { createI18n, resolveLocale } from '../i18n/config';
import { getInitialLocale, saveLocale } from '../i18n/locale.functions';
import { orFailedRead } from '../lib/offline-navigation';
import { PwaRegistration } from '../components/PwaRegistration';
import { DevStyleXInject } from '../components/DevStyleXInject';
import '@fontsource/figtree/400.css';
import '@fontsource/figtree/600.css';
import '@fontsource/figtree/700.css';
import '@fontsource/figtree/800.css';
import { getInitialTheme, saveTheme } from '../features/theme/theme.functions';
import '../styles.css';
import { RefreshStatusProvider } from '../components/RefreshStatusProvider';
import { SkipLink } from '../components/SkipLink';
import { PreferenceControls } from '../components/ui/PreferenceControls/PreferenceControls';
import { useErrorScreenShown } from '../components/route-error-retry';
import { accessibilityStyles } from '../components/accessibility.styles';
import { tabBarStyles } from '../components/ui/TabBar/tab-bar.styles';
import { AppPreferencesContext, type AppTheme } from '../features/preferences/app-preferences';

/** What the hydrated document already shows: `null` on the server and on a first load. */
function renderedPreferences() {
  if (typeof document === 'undefined') return null;
  const { lang, dataset } = document.documentElement;
  if (dataset.appHydrated !== 'true') return null;
  const theme: AppTheme = dataset.theme === 'dark' ? 'dark' : 'light';
  return { locale: resolveLocale(lang), theme };
}

export const Route = createRootRoute({
  beforeLoad: () =>
    orFailedRead(
      async () => ({ locale: await getInitialLocale(), theme: await getInitialTheme() }),
      renderedPreferences
    ),
  component: Root,
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { title: 'Padel Friend' }
    ],
    links: [
      { rel: 'manifest', href: '/manifest.webmanifest' },
      { rel: 'icon', href: '/icons/favicon.png', sizes: '64x64', type: 'image/png' },
      { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' }
    ]
  })
});

function Root() {
  const { locale: initialLocale, theme: initialTheme } = Route.useRouteContext();
  // The router's error screen draws the public header, whatever page it stands on.
  const errorScreen = useErrorScreenShown();
  // The homepage, the privacy policy and log in share the Clubhouse public chrome: icon chips, no
  // pill text.
  const isPublicChrome = useRouterState({
    select: (state) => ['/', '/login', '/privacy'].includes(state.location.pathname)
  });
  const isAuthJourney = useRouterState({
    select: (state) =>
      [
        '/onboarding',
        '/onboarding/account',
        '/onboarding/community',
        '/forgot-password',
        '/reset-password',
        '/auth/confirm-invite'
      ].includes(state.location.pathname)
  });
  const [locale, setLocale] = useState(() => resolveLocale(initialLocale));
  const [theme, setTheme] = useState(initialTheme);
  const [i18n] = useState(() => createI18n(locale));
  const localeRef = useRef(locale);
  const persistedLocaleRef = useRef<string | undefined>(locale);
  const localeRequest = useRef(0);
  const localeQueue = useRef(Promise.resolve());
  useEffect(() => {
    document.documentElement.dataset.appHydrated = 'true';
  }, []);
  const changeLocale = (value: string): Promise<void> => {
    const next = resolveLocale(value);
    const request = ++localeRequest.current;
    localeQueue.current = localeQueue.current
      .catch(() => undefined)
      .then(async () => {
        const previous = localeRef.current;
        let saveSucceeded = false;
        try {
          await saveLocale({ data: next });
          saveSucceeded = true;
          persistedLocaleRef.current = next;
          if (request !== localeRequest.current) return;
          await i18n.changeLanguage(next);
          if (request !== localeRequest.current) {
            await i18n.changeLanguage(previous);
            return;
          }
          localeRef.current = next;
          setLocale(next);
          document.documentElement.lang = next;
        } catch {
          if (!saveSucceeded) persistedLocaleRef.current = undefined;
          if (localeRef.current === previous) {
            try {
              await i18n.changeLanguage(previous);
              if (persistedLocaleRef.current !== previous) {
                await saveLocale({ data: previous });
                persistedLocaleRef.current = previous;
              }
            } catch {
              // Keep the rendered locale unchanged if preference recovery also fails.
            }
          }
        }
      });
    return localeQueue.current;
  };
  const changeTheme = (next: AppTheme) => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    void saveTheme({ data: next });
  };
  return (
    <html lang={locale} data-theme={theme} {...stylex.props(tabBarStyles.documentInset)}>
      <head>
        <HeadContent />
        <DevStyleXInject />
      </head>
      <body {...stylex.props(stylex.defaultMarker())}>
        <I18nextProvider i18n={i18n}>
          <AppPreferencesContext
            value={{
              locale,
              theme: theme === 'dark' ? 'dark' : 'light',
              changeLocale,
              changeTheme
            }}
          >
            <SkipLink />
            <RefreshStatusProvider>
              {(!isAuthJourney || errorScreen) && (
                <PreferenceControls
                  locale={locale}
                  theme={theme === 'dark' ? 'dark' : 'light'}
                  publicChrome={isPublicChrome || errorScreen}
                  onLocaleChange={(next) => void changeLocale(next)}
                  onThemeChange={changeTheme}
                />
              )}
              <div id="main-content" tabIndex={-1} {...stylex.props(accessibilityStyles.content)}>
                <Outlet />
              </div>
              <PwaRegistration />
            </RefreshStatusProvider>
          </AppPreferencesContext>
        </I18nextProvider>
        <Scripts />
      </body>
    </html>
  );
}
