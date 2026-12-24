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
import { ConfirmEmail } from '../src/features/auth/ConfirmEmail';
import { createI18n } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import ptBR from '../src/locales/pt-BR/translation.json';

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

const EMAIL = 'a.very.long.address.that.must.wrap.on.small.phones@example-padel-club.test';
const onChangeEmail = vi.fn<() => void>();

async function mount(locale: 'en' | 'es' | 'pt-BR' = 'en') {
  const i18n = createI18n(locale);
  const rootRoute = createRootRoute({
    component: () => (
      <I18nextProvider i18n={i18n}>
        <Outlet />
      </I18nextProvider>
    )
  });
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: '/onboarding/account',
    component: () => <ConfirmEmail email={EMAIL} next="/matches/e1" onChangeEmail={onChangeEmail} />
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/onboarding/account'] })
  });
  await router.load();
  await act(async () => void render(<RouterProvider router={router} />));
}

const resendButton = () => screen.getByRole('button', { name: /^Resend email/ });
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const press = () => act(async () => void fireEvent.click(resendButton()));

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

describe('ConfirmEmail (frame g0ssH)', () => {
  it('shows the frame content in order, focuses the heading and offers no email app', async () => {
    await mount();

    const heading = screen.getByRole('heading', { level: 1, name: en.auth.confirmTitle });
    expect(document.activeElement).toBe(heading);
    const order = [
      screen.getByText(en.auth.accountStep),
      heading,
      screen.getByText(en.auth.confirmBody),
      screen.getByText(EMAIL),
      screen.getByRole('list'),
      screen.getByText(en.auth.confirmSpamTip),
      screen.getByRole('link', { name: en.auth.signupSignIn }),
      screen.getByText('The link expires in 1 hour.'),
      resendButton()
    ];
    for (const [index, element] of order.slice(1).entries())
      expect(
        order[index]!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      `1${en.auth.confirmStepOpen}`,
      `2${en.auth.confirmStepTap}`,
      `3${en.auth.confirmStepReturn}`
    ]);
    expect(screen.queryByText(/open email app/i)).toBeNull();
    const signIn = screen.getByRole('link', { name: en.auth.signupSignIn });
    expect(signIn.getAttribute('href')).toBe('/login?next=%2Fmatches%2Fe1');
  });

  it('offers a line break before the @, so a short address is not cut mid-word', async () => {
    await mount();
    const address = screen.getByText(EMAIL);
    expect(address.querySelector('wbr')?.nextSibling?.textContent).toBe(
      EMAIL.slice(EMAIL.indexOf('@'))
    );
  });

  it('asks the parent to change the address', async () => {
    await mount();
    fireEvent.click(screen.getByRole('button', { name: en.auth.confirmChangeLabel }));
    expect(onChangeEmail).toHaveBeenCalledOnce();
  });

  it('counts down from opening, stays focusable and allows resending at zero', async () => {
    await mount();

    expect(resendButton().textContent).toBe('Resend email in 1:00');
    expect(resendButton().getAttribute('aria-disabled')).toBe('true');
    expect(resendButton().hasAttribute('disabled')).toBe(false);
    await press();
    expect(resend).not.toHaveBeenCalled();

    await wait(18_000);
    expect(resendButton().textContent).toBe('Resend email in 0:42');
    await wait(42_000);
    expect(resendButton().textContent).toBe(en.auth.confirmResend);
    expect(resendButton().getAttribute('aria-disabled')).not.toBe('true');
  });

  it.each([
    [false, {}],
    [true, { captchaToken: 'token-1' }]
  ])('resends with the return path (captcha %s)', async (enabled, options) => {
    captcha.enabled = enabled;
    captcha.getAuthOptions.mockResolvedValue(options);
    await mount();
    await wait(60_000);

    await press();

    expect(resend).toHaveBeenCalledExactlyOnceWith({
      type: 'signup',
      email: EMAIL,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Fmatches%2Fe1`,
        ...options
      }
    });
    expect(captcha.reset).toHaveBeenCalledOnce();
    expect(screen.getByTestId('captcha-resend')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe(en.auth.confirmResent);
    expect(resendButton().textContent).toBe('Resend email in 1:00');
  });

  it('sends nothing without a captcha token', async () => {
    captcha.getAuthOptions.mockResolvedValue(null);
    await mount();
    await wait(60_000);
    await press();
    expect(resend).not.toHaveBeenCalled();
  });

  it('answers an account-specific error like a success', async () => {
    resend.mockResolvedValue({ error: { status: 400, code: 'user_not_found' } });
    await mount();
    await wait(60_000);
    await press();
    expect(screen.getByRole('status').textContent).toBe(en.auth.confirmResent);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['captcha rejection', { code: 'captcha_failed' }, en.auth.captchaRetry],
    ['rate limit', { status: 429 }, en.auth.confirmResendFailed],
    ['server error', { status: 503 }, en.auth.confirmResendFailed],
    ['network error', { name: 'AuthRetryableFetchError' }, en.auth.confirmResendFailed]
  ])('keeps resend available after a %s', async (_name, error, message) => {
    resend.mockResolvedValue({ error });
    await mount();
    await wait(60_000);

    await press();

    expect(screen.getByRole('alert').textContent).toBe(message);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(resendButton().textContent).toBe(en.auth.confirmResend);
  });

  it('treats a thrown network failure as retryable', async () => {
    resend.mockRejectedValue(new TypeError('offline'));
    await mount();
    await wait(60_000);
    await press();
    expect(screen.getByRole('alert').textContent).toBe(en.auth.confirmResendFailed);
  });

  it.each([
    ['es', es],
    ['pt-BR', ptBR]
  ] as const)('renders in %s', async (locale, copy) => {
    await mount(locale);
    expect(screen.getByRole('heading', { level: 1, name: copy.auth.confirmTitle })).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.auth.confirmChangeLabel }).textContent).toBe(
      copy.auth.confirmChange
    );
  });
});
