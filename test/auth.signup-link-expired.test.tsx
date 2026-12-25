/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter
} from '@tanstack/react-router';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignupLinkExpired } from '../src/features/auth/SignupLinkExpired';
import { createI18n } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';

const resend = vi.hoisted(() =>
  vi.fn<(credentials: unknown) => Promise<{ error: unknown }>>(async () => ({ error: null }))
);
vi.mock('../src/lib/supabase/client', () => ({
  getBrowserClient: () => ({ auth: { resend } })
}));

const captcha = vi.hoisted(() => ({
  enabled: false,
  getAuthOptions: vi.fn<() => Promise<{ captchaToken?: string } | null>>(),
  reset: vi.fn<() => void>(),
  prepare: vi.fn<() => void>()
}));
vi.mock('../src/lib/captcha', () => ({
  useCaptcha: () => ({
    ...captcha,
    waiting: false,
    submitRef: { current: null },
    widgetProps: {}
  })
}));
vi.mock('../src/components/ui/TurnstileWidget/TurnstileWidget', () => ({
  TurnstileWidget: ({ purpose }: { purpose: string }) => <div data-testid={`captcha-${purpose}`} />
}));

const EMAIL = 'player@example.test';

async function mount(next?: string) {
  const i18n = createI18n('en');
  const rootRoute = createRootRoute({
    component: () => (
      <I18nextProvider i18n={i18n}>
        <Outlet />
      </I18nextProvider>
    )
  });
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: '/auth/confirm-invite',
    component: () => <SignupLinkExpired next={next} />
  });
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/login',
    component: () => <div>login</div>
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route, loginRoute]),
    history: createMemoryHistory({ initialEntries: ['/auth/confirm-invite'] })
  });
  await router.load();
  await act(async () => void render(<RouterProvider router={router} />));
}

function fillEmail(email = EMAIL) {
  const input = screen.getByLabelText(en.auth.emailAddress);
  fireEvent.change(input, { target: { value: email } });
}

function submit() {
  const form = document.querySelector('form');
  if (!form) throw new Error('expected the resend form');
  fireEvent.submit(form);
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-01-01T10:00:00Z') });
  captcha.enabled = false;
  captcha.getAuthOptions.mockResolvedValue({});
  resend.mockResolvedValue({ error: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('SignupLinkExpired', () => {
  it('renders the recovery form and preserves the return path on sign in', async () => {
    await mount('/matches/e1?tab=players');

    expect(
      screen.getByRole('heading', { level: 1, name: en.auth.confirmLinkExpiredTitle })
    ).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(en.auth.confirmLinkExpired);
    expect(screen.getByLabelText(en.auth.emailAddress)).toBeTruthy();
    expect(screen.getByRole('button', { name: en.auth.confirmResend })).toBeTruthy();
    expect(screen.getByTestId('captcha-resend')).toBeTruthy();
    expect(screen.getByRole('link', { name: en.auth.loginSubmit }).getAttribute('href')).toBe(
      `/login?next=${encodeURIComponent('/matches/e1?tab=players')}`
    );
  });

  it('rejects an invalid email without calling Auth', async () => {
    await mount();
    fillEmail('not-an-email');

    submit();

    expect(screen.getByText(en.auth.signupInvalid)).toBeTruthy();
    expect(resend).not.toHaveBeenCalled();
  });

  it.each([{}, { captchaToken: 'token-1' }])(
    'resends with the return path and shows the check-inbox screen (%o)',
    async (captchaOptions) => {
      captcha.enabled = Boolean(captchaOptions.captchaToken);
      captcha.getAuthOptions.mockResolvedValue(captchaOptions);
      await mount('/matches/e1');

      fillEmail(`  ${EMAIL}  `);
      await act(async () => {
        submit();
        await Promise.resolve();
      });
      await act(async () => void (await vi.advanceTimersByTimeAsync(0)));

      expect(resend).toHaveBeenCalledExactlyOnceWith({
        type: 'signup',
        email: EMAIL,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Fmatches%2Fe1`,
          ...captchaOptions
        }
      });
      expect(captcha.reset).toHaveBeenCalledOnce();
      expect(screen.getByRole('heading', { level: 1, name: en.auth.confirmTitle })).toBeTruthy();
      expect(screen.getByText(EMAIL)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Resend email in 1:00' })).toBeTruthy();
    }
  );

  it('answers an account-specific error like a success', async () => {
    resend.mockResolvedValue({ error: { status: 400, code: 'user_not_found' } });
    await mount();
    fillEmail();

    await act(async () => {
      submit();
      await Promise.resolve();
    });
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));

    expect(screen.getByRole('heading', { level: 1, name: en.auth.confirmTitle })).toBeTruthy();
    expect(screen.getByText(EMAIL)).toBeTruthy();
  });

  it.each([
    ['captcha rejection', { code: 'captcha_failed' }, en.auth.captchaRetry],
    ['rate limit', { status: 429 }, en.auth.confirmResendFailed],
    ['server error', { status: 503 }, en.auth.confirmResendFailed],
    ['network error', { name: 'AuthRetryableFetchError' }, en.auth.confirmResendFailed]
  ])('keeps the form after a %s', async (_name, error, message) => {
    resend.mockResolvedValue({ error });
    await mount();
    fillEmail();

    await act(async () => {
      submit();
      await Promise.resolve();
    });
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));

    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByRole('button', { name: en.auth.confirmResend })).toBeTruthy();
    expect(captcha.reset).toHaveBeenCalledOnce();
  });

  it('sends nothing without a captcha token', async () => {
    captcha.getAuthOptions.mockResolvedValue(null);
    await mount();
    fillEmail();

    await act(async () => {
      submit();
      await Promise.resolve();
    });
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));

    expect(resend).not.toHaveBeenCalled();
    expect(
      screen.getByRole('heading', { level: 1, name: en.auth.confirmLinkExpiredTitle })
    ).toBeTruthy();
  });
});
