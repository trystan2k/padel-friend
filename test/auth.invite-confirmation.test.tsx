/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter
} from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import { InviteConfirmation } from '../src/features/auth/InviteConfirmation';
import { Route } from '../src/routes/auth.confirm-invite';
import { createI18n } from '../src/i18n/config';
import { PRIVACY_CONTACT_EMAIL } from '../src/features/privacy/privacy-content';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import ptBR from '../src/locales/pt-BR/translation.json';

vi.mock('../src/features/auth/invite-confirmation.functions', () => ({
  getInviteConfirmation: vi.fn<() => Promise<null>>(async () => null)
}));

type Confirmation = Parameters<typeof InviteConfirmation>[0]['confirmation'];

function mount(
  confirmation: Confirmation,
  locale: 'en' | 'es' | 'pt-BR' = 'en',
  kind?: 'signup',
  next?: string,
  retry?: boolean
) {
  return render(
    <I18nextProvider i18n={createI18n(locale)}>
      <InviteConfirmation confirmation={confirmation} kind={kind} next={next} retry={retry} />
    </I18nextProvider>
  );
}

afterEach(cleanup);

// Clubhouse invitation frames b7ymtm (default), syxBk (invalid), wdEqM (expired), KZhFq (busy).
describe('invite confirmation (Clubhouse frames)', () => {
  it('default: one-use POST form with the explicit accept and a cancel to sign in', () => {
    const { container } = mount({ csrf: 'token-1', account: '', email: null });
    const form = container.querySelector('form')!;
    expect(form.getAttribute('method')).toBe('post');
    expect(form.getAttribute('action')).toBe('/auth/callback');
    expect(form.querySelector<HTMLInputElement>('input[name="csrf"]')!.value).toBe('token-1');
    expect(form.querySelector<HTMLInputElement>('input[name="account"]')!.value).toBe('');
    expect(screen.getByText(en.auth.inviteBarTitle)).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 1, name: en.auth.inviteConfirmTitle })
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: en.auth.inviteConfirm }).getAttribute('type')).toBe(
      'submit'
    );
    expect(screen.getByRole('link', { name: en.auth.inviteCancel }).getAttribute('href')).toBe(
      '/login'
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(en.auth.inviteHelpTitle)).toBeNull();
  });

  it('names the signed-in account before it can be replaced and relabels the action', () => {
    mount({ csrf: 'token-2', account: 'user-1', email: 'sam@example.com' });
    expect(screen.getByRole('alert').textContent).toContain('sam@example.com');
    expect(screen.getByRole('button', { name: en.auth.inviteSwitchConfirm })).toBeTruthy();
    cleanup();
    mount({ csrf: 'token-3', account: 'user-1', email: null });
    // The leading ! is the notice's aria-hidden glyph.
    expect(screen.getByRole('alert').textContent).toBe(`!${en.auth.inviteAccountWarningUnknown}`);
  });

  it('busy: submit keeps the form posting but shows the pending state and disables the action', () => {
    const { container } = mount({ csrf: 'token-4', account: '', email: null });
    const form = container.querySelector('form')!;
    // jsdom does not implement form navigation; the React handler is what is under test.
    form.addEventListener('submit', (event) => event.preventDefault());
    fireEvent.submit(form);
    expect(screen.getByRole('heading', { level: 1, name: en.auth.inviteBusyTitle })).toBeTruthy();
    const busy = screen.getByRole('button', { name: en.auth.inviteAccepting });
    expect(busy.hasAttribute('disabled')).toBe(true);
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('button', { name: en.auth.inviteCancel })).toBeNull();
    // The one-use confirmation fields stay mounted while the POST is in flight.
    expect(form.querySelector('input[name="csrf"]')).toBeTruthy();
  });

  it('invalid: could not verify the current account, help card and a way back', () => {
    mount({ error: 'verification_failed' });
    expect(screen.getByRole('heading', { level: 1, name: en.auth.inviteFailedTitle })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(en.auth.inviteConfirmVerificationFailed);
    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: en.auth.inviteHelpTitle })).toBeTruthy();
    expect(screen.getByRole('link', { name: en.auth.inviteHelpLink }).getAttribute('href')).toBe(
      `mailto:${PRIVACY_CONTACT_EMAIL}`
    );
    expect(
      screen.getByRole('link', { name: en.auth.inviteBackToSignIn }).getAttribute('href')
    ).toBe('/login');
  });

  it('expired: no pending confirmation, same help card and way back', () => {
    mount(null);
    expect(
      screen.getByRole('heading', { level: 1, name: en.auth.inviteExpiredTitle })
    ).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(en.auth.inviteConfirmExpired);
    expect(document.querySelector('form')).toBeNull();
    expect(screen.getByRole('link', { name: en.auth.inviteBackToSignIn })).toBeTruthy();
  });

  it.each([
    ['es', es],
    ['pt-BR', ptBR]
  ] as const)('renders every new state in %s without falling back to English', (locale, copy) => {
    mount(null, locale);
    expect(
      screen.getByRole('heading', { level: 1, name: copy.auth.inviteExpiredTitle })
    ).toBeTruthy();
    expect(copy.auth.inviteExpiredTitle).not.toBe(en.auth.inviteExpiredTitle);
    for (const key of [
      'inviteBarTitle',
      'inviteAccepting',
      'inviteBusyTitle',
      'inviteBusyDescription',
      'inviteFailedTitle',
      'inviteHelpTitle',
      'inviteHelpHint',
      'inviteHelpLink',
      'inviteBackToSignIn',
      'passwordStrengthLabel',
      'passwordStrengthEmpty',
      'passwordStrengthWeak',
      'passwordStrengthFair',
      'passwordStrengthGood',
      'passwordStrengthStrong'
    ] as const)
      expect(copy.auth[key]).toBeTruthy();
  });

  it('writes the invitation actions in sentence case, not uppercase', () => {
    for (const copy of [en, es, ptBR])
      for (const key of ['inviteConfirm', 'inviteSwitchConfirm', 'inviteCancel'] as const)
        expect(copy.auth[key]).not.toBe(copy.auth[key].toUpperCase());
  });
});

describe('sign-up confirmation (same layout, account copy)', () => {
  it('asks to confirm the email under the create account bar', () => {
    const { container } = mount({ csrf: 'token', account: '', email: null }, 'en', 'signup');
    expect(screen.getByText(en.auth.accountBarTitle)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: en.auth.confirmTitle })).toBeTruthy();
    expect(screen.getByText(en.auth.confirmLinkDescription)).toBeTruthy();
    expect(screen.getByRole('button', { name: en.auth.confirmAction })).toBeTruthy();

    const form = container.querySelector('form')!;
    form.addEventListener('submit', (event) => event.preventDefault());
    fireEvent.submit(form);
    expect(screen.getByRole('heading', { level: 1, name: en.auth.confirmBusyTitle })).toBeTruthy();
    expect(screen.getByRole('button', { name: en.auth.confirmBusyAction })).toBeTruthy();
  });

  it('warns before replacing the signed-in account', () => {
    mount({ csrf: 'token', account: 'user-1', email: 'sam@example.com' }, 'en', 'signup');
    expect(screen.getByRole('alert').textContent).toContain('sam@example.com');
    expect(screen.getByRole('button', { name: en.auth.confirmSwitchAction })).toBeTruthy();
  });

  it('expired: offers email resend and log in, without the organizer help', () => {
    mount(null, 'en', 'signup');
    expect(
      screen.getByRole('heading', { level: 1, name: en.auth.confirmLinkExpiredTitle })
    ).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(en.auth.confirmLinkExpired);
    expect(screen.queryByText(en.auth.inviteHelpTitle)).toBeNull();
    expect(screen.getByLabelText(en.auth.emailAddress)).toBeTruthy();
    expect(screen.getByRole('button', { name: en.auth.confirmResend })).toBeTruthy();
    expect(screen.getByRole('link', { name: en.auth.loginSubmit }).getAttribute('href')).toBe(
      '/login'
    );
  });

  it('expired with a failed verification: offers the recovery action again', () => {
    mount({ error: 'verification_failed' }, 'en', 'signup');
    expect(
      screen.getByRole('heading', { level: 1, name: en.auth.confirmLinkFailedTitle })
    ).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(en.auth.confirmLinkFailed);
    expect(screen.getByRole('link', { name: en.auth.loginSubmit }).getAttribute('href')).toBe(
      '/login'
    );
    expect(screen.getByRole('link', { name: en.auth.signupLink }).getAttribute('href')).toBe(
      '/onboarding/account'
    );
  });

  it('keeps the pending confirmation usable after a retryable verification failure', () => {
    mount(
      { csrf: 'token', account: 'user-1', email: 'sam@example.com' },
      'en',
      'signup',
      undefined,
      true
    );
    expect(
      screen
        .getAllByRole('alert')
        .some((node) => node.textContent?.includes(en.auth.confirmRetryFailed))
    ).toBe(true);
    expect(screen.getByRole('button', { name: en.auth.confirmSwitchAction })).toBeTruthy();
  });

  it('posts its kind with the form, for the wording if the link has gone', () => {
    const { container } = mount({ csrf: 'token', account: '', email: null }, 'en', 'signup');
    expect(container.querySelector<HTMLInputElement>('input[name="kind"]')!.value).toBe('signup');
    cleanup();
    const invite = mount({ csrf: 'token', account: '', email: null });
    expect(invite.container.querySelector('input[name="kind"]')).toBeNull();
  });

  it('says plain Cancel when there is no account to keep', () => {
    mount({ csrf: 'token', account: '', email: null }, 'en', 'signup');
    expect(screen.getByRole('link', { name: en.auth.confirmCancel })).toBeTruthy();
    expect(screen.queryByRole('link', { name: en.auth.inviteCancel })).toBeNull();
    cleanup();
    mount({ csrf: 'token', account: 'user-1', email: 'sam@example.com' }, 'en', 'signup');
    expect(screen.getByRole('link', { name: en.auth.inviteCancel })).toBeTruthy();
  });
});

describe('sign-up confirmation keeps the return path', () => {
  const next = '/matches/e1?tab=a&b=1';
  const query = `?next=${encodeURIComponent(next)}`;
  const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href');

  it.each([
    ['expired', null],
    ['unverified', { error: 'verification_failed' as const }]
  ])('on the %s state preserves next on sign in', (_state, confirmation) => {
    mount(confirmation, 'en', 'signup', next);
    expect(href(en.auth.loginSubmit)).toBe(`/login${query}`);
  });

  it('on the unverified state preserves next on create account', () => {
    mount({ error: 'verification_failed' }, 'en', 'signup', next);
    expect(href(en.auth.signupLink)).toBe(`/onboarding/account${query}`);
  });

  it('on the form: posted for a stale submit, and on cancel', () => {
    const { container } = mount({ csrf: 't', account: '', email: null }, 'en', 'signup', next);
    expect(container.querySelector<HTMLInputElement>('input[name="next"]')!.value).toBe(next);
    expect(href(en.auth.confirmCancel)).toBe(`/login${query}`);
  });

  it('but never on an invitation', () => {
    const { container } = mount({ csrf: 't', account: '', email: null }, 'en', undefined, next);
    expect(container.querySelector('input[name="next"]')).toBeNull();
    expect(href(en.auth.inviteCancel)).toBe('/login');
    cleanup();
    mount(null, 'en', undefined, next);
    expect(href(en.auth.inviteBackToSignIn)).toBe('/login');
  });
});

describe('/auth/confirm-invite route', () => {
  async function renderRoute(query: string) {
    const i18n = createI18n('en');
    const rootRoute = createRootRoute();
    const route = createRoute({
      getParentRoute: () => rootRoute,
      path: '/auth/confirm-invite',
      validateSearch: Route.options.validateSearch,
      loader: () => null,
      component: Route.options.component
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([route]),
      history: createMemoryHistory({ initialEntries: [`/auth/confirm-invite${query}`] })
    });
    await router.load();
    await act(
      async () =>
        void render(
          <I18nextProvider i18n={i18n}>
            <RouterProvider router={router} />
          </I18nextProvider>
        )
    );
  }

  // The router merges the raw search back into the validated one, so unknown values get through.
  it.each([
    ['', en.auth.inviteExpiredTitle],
    ['?kind=signup', en.auth.confirmLinkExpiredTitle],
    ['?kind=bogus', en.auth.inviteExpiredTitle],
    ['?kind=toString', en.auth.inviteExpiredTitle]
  ])('renders "%s" without crashing', async (query, title) => {
    await renderRoute(query);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
  });

  it.each([
    ['?kind=signup&next=%2Fmatches%2Fe1', '/login?next=%2Fmatches%2Fe1'],
    ['?kind=signup&next=%2F%2Fevil.com', '/login'],
    ['?kind=signup&next=https%3A%2F%2Fevil.com', '/login'],
    ['?kind=signup&next=1', '/login']
  ])('normalizes next from "%s"', async (query, login) => {
    await renderRoute(query);
    expect(screen.getByRole('link', { name: en.auth.loginSubmit }).getAttribute('href')).toBe(
      login
    );
  });
});
