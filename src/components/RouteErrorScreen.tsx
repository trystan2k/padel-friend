import * as stylex from '@stylexjs/stylex';
import { HeadContent, Scripts } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie, getRequestHeader } from '@tanstack/react-start/server';
import { useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { useAppPreferences, type AppTheme } from '../features/preferences/app-preferences';
import { createI18n, resolveLocale } from '../i18n/config';
import { tabBar } from './ui/TabBar/tab-bar.stylex';
import '../styles.css';
import { DevStyleXInject } from './DevStyleXInject';
import { useRouteRetry } from './route-error-retry';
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

/** Frame AkVpC. */
function PageNotLoaded() {
  const { attempt, start } = useRouteRetry();
  return (
    <main {...stylex.props(styles.page)}>
      <LoadError headingLevel={1} attempt={attempt} onRetry={start} />
    </main>
  );
}

/** The root route failed, so there is no document and no translations around the screen. */
function StandaloneScreen() {
  const [{ locale, theme }] = useState(readPreferences);
  const [i18n] = useState(() => createI18n(locale));
  return (
    <html lang={locale} data-theme={theme}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <title>Padel Friend</title>
        <HeadContent />
        <DevStyleXInject />
      </head>
      <body>
        <I18nextProvider i18n={i18n}>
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
  page: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    // The tab bar's clearance takes its own height after the screen.
    minHeight: {
      default: '100dvh',
      [stylex.when.ancestor(':has([data-app-nav])')]: `calc(100dvh - ${tabBar.height})`
    },
    paddingInline: 'var(--space-20)',
    // Equal at both ends, so the card stays centred and never reaches under the floating chips.
    // A short landscape screen has no room below the chips: the card narrows to pass between them.
    // A narrow one has no room beside them either, so it keeps the padding and scrolls.
    paddingBlock: {
      default: 'calc(env(safe-area-inset-top, 0px) + var(--space-40) * 2)',
      '@media (max-height: 479px) and (min-width: 560px)': 'var(--space-12)'
    },
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: {
      default: 'calc(var(--space-40) * 16)',
      '@media (max-height: 479px) and (min-width: 560px)':
        'min(var(--space-40) * 16, 100% - var(--space-40) * 6)'
    },
    marginInline: 'auto'
  }
});
