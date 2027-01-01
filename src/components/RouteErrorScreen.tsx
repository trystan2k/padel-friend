import * as stylex from '@stylexjs/stylex';
import { HeadContent, Scripts } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie, getRequestHeader } from '@tanstack/react-start/server';
import { useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { useAppPreferences, type AppTheme } from '../features/preferences/app-preferences';
import { saveTheme } from '../features/theme/theme.functions';
import { createI18n, resolveLocale } from '../i18n/config';
import { saveLocale } from '../i18n/locale.functions';
import { tabBar } from './ui/TabBar/tab-bar.stylex';
import '../styles.css';
import { DevStyleXInject } from './DevStyleXInject';
import { PreferenceControls } from './ui/PreferenceControls/PreferenceControls';
import { publicPageStyles } from './public-page.styles';
import { useRouteRetry } from './route-error-retry';
import { AppHeader } from './ui/AppHeader/AppHeader';
import { LoadError } from './ui/LoadError/LoadError';

const themeOf = (value: string | undefined): AppTheme => (value === 'dark' ? 'dark' : 'light');

// Without the root layout nothing has read the preferences: from the request on the server, and in
// the browser from the document the server rendered.
const readPreferences = createIsomorphicFn()
  .server(() => ({
    locale: resolveLocale(
      getCookie('locale') ?? getRequestHeader('accept-language')?.split(',')[0]
    ),
    theme: themeOf(getCookie('theme'))
  }))
  .client(() => ({
    locale: resolveLocale(document.documentElement.lang || navigator.language),
    theme: themeOf(document.documentElement.dataset.theme)
  }));

/**
 * Frames AkVpC and uU6ej (inside the app, above the tab bar). The language and theme controls of the
 * header float over its end, drawn by the root layout or by the standalone document.
 */
function PageNotLoaded() {
  const { t } = useTranslation();
  const { attempt, start } = useRouteRetry();
  return (
    <div {...stylex.props(styles.screen)}>
      <AppHeader brand={t('publicHomepage.brand')} xstyle={publicPageStyles.column} />
      <main {...stylex.props(publicPageStyles.column, styles.content)}>
        <LoadError headingLevel={1} attempt={attempt} onRetry={start} />
      </main>
    </div>
  );
}

/** The root route failed, so there is no document and no translations around the screen. */
function StandaloneScreen() {
  const [initial] = useState(readPreferences);
  const [locale, setLocale] = useState(initial.locale);
  const [theme, setTheme] = useState(initial.theme);
  const [i18n] = useState(() => createI18n(initial.locale));
  // Shown at once; the document keeps them for the screen after a retry, and the cookie for the
  // next load. Saving may fail along with everything else here.
  const changeLocale = (value: string) => {
    const next = resolveLocale(value);
    setLocale(next);
    document.documentElement.lang = next;
    void i18n.changeLanguage(next);
    void saveLocale({ data: next }).catch(() => undefined);
  };
  const changeTheme = (next: AppTheme) => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    void saveTheme({ data: next }).catch(() => undefined);
  };
  return (
    <html lang={locale} data-theme={theme}>
      <head>
        {/* The root route's head() runs also when its beforeLoad failed: meta, title and links. */}
        <HeadContent />
        <DevStyleXInject />
      </head>
      <body>
        <I18nextProvider i18n={i18n}>
          <PreferenceControls
            locale={locale}
            theme={theme}
            publicChrome
            onLocaleChange={changeLocale}
            onThemeChange={changeTheme}
          />
          <PageNotLoaded />
        </I18nextProvider>
        <Scripts />
      </body>
    </html>
  );
}

/** The router's screen for a route that failed and has none of its own. */
export function RouteErrorScreen() {
  return useAppPreferences() ? <PageNotLoaded /> : <StandaloneScreen />;
}

const styles = stylex.create({
  screen: {
    display: 'flex',
    flexDirection: 'column',
    // The tab bar's clearance takes its own height after the screen.
    minHeight: {
      default: '100dvh',
      [stylex.when.ancestor(':has([data-app-nav])')]: `calc(100dvh - ${tabBar.height})`
    }
  },
  // The card stays centred in the space the header leaves.
  content: {
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    justifyContent: 'center',
    paddingBlock: 'var(--space-24)',
    paddingInlineStart: 'max(var(--space-20), env(safe-area-inset-left, 0px))',
    paddingInlineEnd: 'max(var(--space-20), env(safe-area-inset-right, 0px))'
  }
});
