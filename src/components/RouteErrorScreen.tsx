import * as stylex from '@stylexjs/stylex';
import { HeadContent, Scripts, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie, getRequestHeader } from '@tanstack/react-start/server';
import { useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { useAppPreferences, type AppTheme } from '../features/preferences/app-preferences';
import { createI18n, resolveLocale } from '../i18n/config';
import '../styles.css';
import { DevStyleXInject } from './DevStyleXInject';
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
function PageNotLoaded({ reset }: Partial<ErrorComponentProps>) {
  const router = useRouter();
  return (
    <main {...stylex.props(styles.page)}>
      <LoadError
        headingLevel={1}
        onRetry={async () => {
          await router.invalidate({ sync: true });
          reset?.();
        }}
      />
    </main>
  );
}

/** The root route failed, so there is no document and no translations around the screen. */
function StandaloneScreen(props: ErrorComponentProps) {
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
          <PageNotLoaded {...props} />
        </I18nextProvider>
        <Scripts />
      </body>
    </html>
  );
}

/** The router's screen for a route that failed and has none of its own. */
export function RouteErrorScreen(props: ErrorComponentProps) {
  return useAppPreferences() ? <PageNotLoaded {...props} /> : <StandaloneScreen {...props} />;
}

const styles = stylex.create({
  page: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    minHeight: '100dvh',
    paddingInline: 'var(--space-20)',
    // Equal at both ends, so the card stays centred and never reaches under the floating chips.
    paddingBlock: 'calc(env(safe-area-inset-top, 0px) + var(--space-40) * 2)',
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: 'calc(var(--space-40) * 16)',
    marginInline: 'auto'
  }
});
