/**
 * @vitest-environment jsdom
 */
import userEvent from '@testing-library/user-event';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import type { ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter
} from '@tanstack/react-router';
import en from '../src/locales/en/translation.json';
import { createI18n } from '../src/i18n/config';
import { LoginWelcome } from '../src/features/auth/LoginWelcome';

// The Welcome screen must never touch a Supabase signup path: /login is sign-in only and the
// only route into registration is the "Create account" LINK. The browser client double records
// every auth call so both the sign-in wiring and the signup absence stay asserted.
const supabaseBrowser = vi.hoisted(() => {
  const signInWithOAuth =
    vi.fn<
      (credentials: {
        provider: string;
        options: { redirectTo: string };
      }) => Promise<{ error: Error | null }>
    >();
  const signInWithPassword =
    vi.fn<(credentials: { email: string; password: string }) => Promise<{ error: Error | null }>>();
  const signUp = vi.fn<() => void>();
  return {
    signInWithOAuth,
    signInWithPassword,
    signUp,
    getBrowserClient: vi.fn<
      () => {
        auth: {
          signInWithOAuth: typeof signInWithOAuth;
          signInWithPassword: typeof signInWithPassword;
          signUp: typeof signUp;
        };
      }
    >(() => ({ auth: { signInWithOAuth, signInWithPassword, signUp } }))
  };
});
vi.mock('../src/lib/supabase/client', () => ({
  getBrowserClient: supabaseBrowser.getBrowserClient
}));

const locationAssign = vi.hoisted(() => vi.fn<(url: string) => void>());
vi.mock('../src/features/auth/navigate', () => ({ navigateAfterAuth: locationAssign }));

const i18n = createI18n('en');

function providers(node: ReactElement) {
  return createElement(I18nextProvider, { i18n }, node);
}

type WelcomeProps = {
  next?: string;
  authError?: boolean;
  linkError?: boolean;
  resetSent?: boolean;
};

async function renderWelcome(props: WelcomeProps = {}) {
  const rootRoute = createRootRoute({
    component: () => providers(createElement(Outlet))
  });
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/login',
    component: () => createElement(LoginWelcome, props)
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([loginRoute]),
    history: createMemoryHistory({ initialEntries: ['/login'] })
  });
  await router.load();
  render(createElement(RouterProvider, { router }));
  return router;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Submitting through fireEvent.submit exercises the component's own onSubmit wiring without
// depending on the browser's native constraint validation before a submit-button click.
function submitSignInForm(): void {
  const form = document.querySelector('form');
  if (!form) throw new Error('expected the Welcome screen to render a sign-in form');
  fireEvent.submit(form);
}

function precedes(first: Element, second: Element): boolean {
  return (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

describe('LoginWelcome', () => {
  it('renders the Welcome brand, title and subtitle from the i18n catalog', async () => {
    await renderWelcome();

    expect(screen.getByText(en.auth.loginBrand)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(en.auth.welcomeTitle);
    expect(screen.getByText(en.auth.welcomeSubtitle)).toBeTruthy();
  });

  it('follows frame wzWLt: brand, title, body, credentials, Log in, the "or" divider, Google, sign-up', async () => {
    await renderWelcome();

    const google = screen.getByRole('button', { name: en.signInWithGoogle });
    const or = screen.getByText(en.auth.or, { exact: true });
    const email = screen.getByLabelText(en.auth.loginEmailLabel);
    const password = screen.getByLabelText(en.auth.loginPasswordLabel);
    const forgot = screen.getByRole('link', { name: en.auth.forgotLink });
    const submit = screen.getByRole('button', { name: en.auth.loginSubmit });

    const brand = screen.getByText(en.auth.loginBrand);
    const title = screen.getByRole('heading', { level: 1 });
    const body = screen.getByText(en.auth.welcomeSubtitle);
    const signup = screen.getByRole('link', { name: en.auth.signupLink });

    expect(precedes(brand, title)).toBe(true);
    expect(precedes(title, body)).toBe(true);
    expect(precedes(body, email)).toBe(true);
    expect(precedes(email, password)).toBe(true);
    expect(precedes(password, forgot)).toBe(true);
    expect(precedes(forgot, submit)).toBe(true);
    expect(precedes(submit, or)).toBe(true);
    expect(precedes(or, google)).toBe(true);
    expect(precedes(google, signup)).toBe(true);
    // Google stays outside the credential form: it never submits it.
    expect(google.closest('form')).toBeNull();
  });

  it('renders the brand tile as decoration and the copy in sentence case', async () => {
    await renderWelcome();

    const brand = screen.getByText(en.auth.loginBrand);
    expect(brand.previousElementSibling?.getAttribute('aria-hidden')).toBe('true');
    for (const label of [en.signInWithGoogle, en.auth.loginSubmit, en.auth.or]) {
      expect(label).not.toBe(label.toUpperCase());
    }
  });

  it('leaves the privacy link to the public homepage', async () => {
    await renderWelcome();

    expect(screen.queryByRole('link', { name: en.auth.privacyLink })).toBeNull();
  });

  it('shows and hides the typed password without submitting', async () => {
    await renderWelcome();
    const password = screen.getByLabelText(en.auth.loginPasswordLabel);

    await userEvent.click(screen.getByRole('button', { name: en.auth.showPassword }));
    expect(password.getAttribute('type')).toBe('text');
    await userEvent.click(screen.getByRole('button', { name: en.auth.hidePassword }));
    expect(password.getAttribute('type')).toBe('password');
    expect(supabaseBrowser.signInWithPassword).not.toHaveBeenCalled();
  });

  it('links to password recovery and preserves an optional validated next path', async () => {
    await renderWelcome({ next: '/matches?tab=history' });

    const link = screen.getByRole('link', { name: en.auth.forgotLink });
    const href = new URL(link.getAttribute('href') ?? '', 'http://localhost');
    expect(href.pathname).toBe('/forgot-password');
    expect(href.searchParams.get('next')).toBe('/matches?tab=history');
    expect(link.tagName).toBe('A');
    expect(link.tabIndex).toBe(0);
  });

  it('announces the reset confirmation state without replacing the login form', async () => {
    await renderWelcome({ resetSent: true });

    const notice = screen.getByRole('status');
    expect(notice.textContent).toContain(en.auth.inboxNoticeCopy);
    // Frame FZlHy: the envelope glyph is decoration, the message is the only announced text.
    expect(notice.querySelector('[aria-hidden="true"] svg')).not.toBeNull();
    const resend = screen.getByRole('link', { name: en.auth.resendLink });
    expect(resend.getAttribute('href')).toBe('/forgot-password');
    expect(resend.parentElement?.textContent).toContain(en.auth.resendPrompt);
    expect(precedes(notice, resend)).toBe(true);
    expect(precedes(resend, screen.getByLabelText(en.auth.loginEmailLabel))).toBe(true);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(en.auth.welcomeTitle);
    expect(screen.getByLabelText(en.auth.loginEmailLabel)).toBeTruthy();
    expect(screen.getByRole('button', { name: en.auth.loginSubmit })).toBeTruthy();
  });

  it('offers the resend row only after a reset request, keeping next', async () => {
    await renderWelcome();
    expect(screen.queryByRole('link', { name: en.auth.resendLink })).toBeNull();
    cleanup();

    await renderWelcome({ resetSent: true, next: '/matches' });
    const resend = screen.getByRole('link', { name: en.auth.resendLink });
    const href = new URL(resend.getAttribute('href') ?? '', 'http://localhost');
    expect(href.searchParams.get('next')).toBe('/matches');
  });

  it('keeps the correct autocomplete hints and placeholder copy on both fields', async () => {
    await renderWelcome();

    const email = screen.getByLabelText(en.auth.loginEmailLabel);
    expect(email.getAttribute('autocomplete')).toBe('email');
    expect(email.getAttribute('placeholder')).toBe(en.auth.loginEmailPlaceholder);
    expect(email.getAttribute('type')).toBe('email');

    const password = screen.getByLabelText(en.auth.loginPasswordLabel);
    expect(password.getAttribute('autocomplete')).toBe('current-password');
    expect(password.getAttribute('type')).toBe('password');
    expect(password.getAttribute('placeholder')).toBe(en.auth.loginPasswordPlaceholder);
  });

  it('offers registration only as a real link to /onboarding/account and never calls signUp', async () => {
    await renderWelcome({ next: '/matches?tab=history' });

    // No register toggle and no signup submit button anywhere on the Welcome screen.
    expect(screen.queryByRole('button', { name: en.auth.signupSubmit })).toBeNull();

    const link = screen.getByRole('link', { name: en.auth.signupLink });
    const href = link.getAttribute('href') ?? '';
    expect(href.startsWith('/onboarding/account?')).toBe(true);
    expect(new URL(href, 'http://localhost').searchParams.get('next')).toBe('/matches?tab=history');

    // Full-document navigation cannot run in jsdom; E2E exercises the click and destination.
    // This component must never initiate registration itself.
    expect(supabaseBrowser.signUp).not.toHaveBeenCalled();
  });

  it('falls back to /dashboard for a hostile next on both the link and the sign-in redirect', async () => {
    const user = userEvent.setup();
    supabaseBrowser.signInWithPassword.mockResolvedValueOnce({ error: null });
    await renderWelcome({ next: '//evil.com' });

    const link = screen.getByRole('link', { name: en.auth.signupLink });
    expect(
      new URL(link.getAttribute('href') ?? '', 'http://localhost').searchParams.get('next')
    ).toBe('/dashboard');

    await user.type(screen.getByLabelText(en.auth.loginEmailLabel), 'player@test.local');
    await user.type(screen.getByLabelText(en.auth.loginPasswordLabel), 'Password123!');
    submitSignInForm();

    await waitFor(() => expect(locationAssign).toHaveBeenCalledTimes(1));
    expect(locationAssign).toHaveBeenCalledWith('/dashboard');
  });

  it('submits email and password through signInWithPassword and navigates to the safe next', async () => {
    const user = userEvent.setup();
    supabaseBrowser.signInWithPassword.mockResolvedValueOnce({ error: null });
    await renderWelcome({ next: '/matches?tab=history' });

    await user.type(screen.getByLabelText(en.auth.loginEmailLabel), 'player@test.local');
    await user.type(screen.getByLabelText(en.auth.loginPasswordLabel), 'Password123!');
    submitSignInForm();

    await waitFor(() => expect(locationAssign).toHaveBeenCalledTimes(1));
    expect(locationAssign).toHaveBeenCalledWith('/matches?tab=history');
    expect(supabaseBrowser.signInWithPassword).toHaveBeenCalledWith({
      email: 'player@test.local',
      password: 'Password123!'
    });
    expect(supabaseBrowser.signUp).not.toHaveBeenCalled();
  });

  it('shows a non-blocking policy hint for a legacy password and still attempts sign-in', async () => {
    const user = userEvent.setup();
    supabaseBrowser.signInWithPassword.mockResolvedValueOnce({ error: null });
    await renderWelcome({});

    const hint = en.auth.passwordLegacyHint.replace('{{min}}', '10');
    await user.type(screen.getByLabelText(en.auth.loginEmailLabel), 'player@test.local');
    await user.type(screen.getByLabelText(en.auth.loginPasswordLabel), '123456');
    expect(screen.getByText(hint)).toBeTruthy();
    submitSignInForm();

    await waitFor(() => expect(supabaseBrowser.signInWithPassword).toHaveBeenCalledTimes(1));
    expect(supabaseBrowser.signInWithPassword).toHaveBeenCalledWith({
      email: 'player@test.local',
      password: '123456'
    });
  });

  it('shows no policy hint for a compliant or empty password', async () => {
    const user = userEvent.setup();
    await renderWelcome({});

    const hint = en.auth.passwordLegacyHint.replace('{{min}}', '10');
    await user.type(screen.getByLabelText(en.auth.loginPasswordLabel), 'Password123!');
    expect(screen.queryByText(hint)).toBeNull();
  });

  it('shows the localized unauthorized alert and re-enables the form when sign-in fails', async () => {
    const user = userEvent.setup();
    supabaseBrowser.signInWithPassword.mockResolvedValueOnce({ error: new Error('invalid') });
    await renderWelcome();

    await user.type(screen.getByLabelText(en.auth.loginEmailLabel), 'player@test.local');
    await user.type(screen.getByLabelText(en.auth.loginPasswordLabel), 'Password123!');
    submitSignInForm();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(en.auth.unauthorized);
    expect(screen.getByRole('button', { name: en.auth.loginSubmit }).hasAttribute('disabled')).toBe(
      false
    );
    expect(locationAssign).not.toHaveBeenCalled();
  });

  it('holds the sign-in until the captcha token arrives, then sends it', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-key');
    const provider: { done?: (token: string) => void } = {};
    const execute = vi.fn<(widgetId: string) => void>();
    const reset = vi.fn<(widgetId: string) => void>();
    window.turnstile = {
      render: (_container, options) => {
        provider.done = options.callback;
        return 'widget';
      },
      execute,
      reset,
      remove: vi.fn<(widgetId: string) => void>()
    };
    try {
      const user = userEvent.setup();
      supabaseBrowser.signInWithPassword.mockResolvedValueOnce({ error: new Error('invalid') });
      await renderWelcome();
      const script = document.querySelector('script[src*="turnstile"]');
      if (!script) throw new Error('missing provider script');
      fireEvent.load(script);
      await waitFor(() => expect(provider.done).toBeDefined());

      await user.type(screen.getByLabelText(en.auth.loginEmailLabel), 'player@test.local');
      expect(execute).toHaveBeenCalledOnce();
      await user.type(screen.getByLabelText(en.auth.loginPasswordLabel), 'Password123!');
      submitSignInForm();

      const waiting = await screen.findByRole('button', { name: en.auth.captchaWaiting });
      // Busy but still focusable, so the dialog can hand focus back to it.
      expect(waiting.getAttribute('aria-disabled')).toBe('true');
      expect(waiting.hasAttribute('disabled')).toBe(false);
      expect(supabaseBrowser.signInWithPassword).not.toHaveBeenCalled();

      act(() => provider.done?.('captcha-token'));
      await screen.findByRole('alert');
      expect(supabaseBrowser.signInWithPassword).toHaveBeenCalledExactlyOnceWith({
        email: 'player@test.local',
        password: 'Password123!',
        options: { captchaToken: 'captcha-token' }
      });
      expect(reset).toHaveBeenCalledWith('widget');
    } finally {
      vi.unstubAllEnvs();
      delete window.turnstile;
    }
  });

  it('starts Google OAuth against /auth/callback preserving a non-default next', async () => {
    const user = userEvent.setup();
    supabaseBrowser.signInWithOAuth.mockResolvedValueOnce({ error: null });
    await renderWelcome({ next: '/matches?tab=history' });

    await user.click(screen.getByRole('button', { name: en.signInWithGoogle }));

    await waitFor(() => expect(supabaseBrowser.signInWithOAuth).toHaveBeenCalledTimes(1));
    const call = supabaseBrowser.signInWithOAuth.mock.calls[0]?.[0];
    if (!call) throw new Error('expected Google OAuth credentials');
    expect(call.provider).toBe('google');
    const redirectTo = new URL(call.options.redirectTo);
    expect(redirectTo.pathname).toBe('/auth/callback');
    expect(redirectTo.searchParams.get('next')).toBe('/matches?tab=history');
  });

  it('omits the next parameter from the OAuth callback for the default /dashboard destination', async () => {
    const user = userEvent.setup();
    supabaseBrowser.signInWithOAuth.mockResolvedValueOnce({ error: null });
    await renderWelcome();

    await user.click(screen.getByRole('button', { name: en.signInWithGoogle }));

    await waitFor(() => expect(supabaseBrowser.signInWithOAuth).toHaveBeenCalledTimes(1));
    const call = supabaseBrowser.signInWithOAuth.mock.calls[0]?.[0];
    if (!call) throw new Error('expected Google OAuth credentials');
    expect(new URL(call.options.redirectTo).searchParams.has('next')).toBe(false);
  });

  it('keeps every control disabled while the OAuth navigation is in progress', async () => {
    const user = userEvent.setup();
    supabaseBrowser.signInWithOAuth.mockReturnValueOnce(new Promise(() => {}));
    await renderWelcome();

    await user.click(screen.getByRole('button', { name: en.signInWithGoogle }));

    expect(screen.getByRole('button', { name: en.signInWithGoogle }).hasAttribute('disabled')).toBe(
      true
    );
    expect(screen.getByLabelText(en.auth.loginEmailLabel).hasAttribute('disabled')).toBe(true);
    expect(screen.getByLabelText(en.auth.loginPasswordLabel).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: en.auth.loginSubmit }).hasAttribute('disabled')).toBe(
      true
    );
  });

  it('shows the localized Google error and re-enables controls when the provider call fails', async () => {
    const user = userEvent.setup();
    supabaseBrowser.signInWithOAuth.mockResolvedValueOnce({ error: new Error('popup closed') });
    await renderWelcome();

    await user.click(screen.getByRole('button', { name: en.signInWithGoogle }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(en.googleSignInError);
    expect(screen.getByRole('button', { name: en.signInWithGoogle }).hasAttribute('disabled')).toBe(
      false
    );
  });

  it('surfaces the callback-failure alert passed from the route (authError search flag)', async () => {
    await renderWelcome({ authError: true });

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(en.googleSignInError);
  });

  it('explains a failed sign-up link without talking about Google', async () => {
    await renderWelcome({ linkError: true });

    expect(screen.getByRole('alert').textContent).toBe(en.auth.linkFailed);
  });
});
