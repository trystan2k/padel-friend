/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, it, vi } from 'vitest';
import { TurnstileWidget } from '../src/components/ui/TurnstileWidget/TurnstileWidget';
import { createI18n } from '../src/i18n/config';
import type { CaptchaAuthOptions } from '../src/lib/captcha';

type Options = Parameters<NonNullable<Window['turnstile']>['render']>[1];
type Locale = 'en' | 'pt-BR' | 'es';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  delete window.turnstile;
  delete document.documentElement.dataset.theme;
  document.querySelectorAll('script[src*="turnstile"]').forEach((script) => script.remove());
  vi.resetModules();
});

function installTurnstile() {
  const provider: { options?: Options } = {};
  const api = {
    render: vi.fn<NonNullable<Window['turnstile']>['render']>((_container, options) => {
      provider.options = options;
      return 'widget';
    }),
    execute: vi.fn<NonNullable<Window['turnstile']>['execute']>(),
    reset: vi.fn<NonNullable<Window['turnstile']>['reset']>(),
    remove: vi.fn<NonNullable<Window['turnstile']>['remove']>()
  };
  window.turnstile = api;
  return { api, provider };
}

// The hook and the widget wired as the auth forms wire them.
async function renderForm(locale: Locale = 'en') {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-key');
  const i18n = createI18n(locale);
  // Isolate the script-loader singleton between cases.
  const { TurnstileWidget: Widget } =
    await import('../src/components/ui/TurnstileWidget/TurnstileWidget');
  const { useCaptcha } = await import('../src/lib/captcha');
  const submitted = vi.fn<(options: CaptchaAuthOptions | null) => void>();

  function Form() {
    const { submitRef, ...captcha } = useCaptcha();
    return (
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          submitted(await captcha.getAuthOptions());
        }}
      >
        <input aria-label="email" onFocus={captcha.prepare} />
        <button type="submit" ref={submitRef}>
          send
        </button>
        <Widget {...captcha.widgetProps} purpose="login" />
      </form>
    );
  }

  const view = render(
    <I18nextProvider i18n={i18n}>
      <Form />
    </I18nextProvider>
  );
  const status = screen.getByRole('status');
  const script = () => {
    const element = document.querySelector('script[src*="turnstile"]');
    if (!element) throw new Error('missing provider script');
    return element;
  };
  return {
    i18n,
    view,
    status,
    script,
    submitted,
    email: screen.getByRole('textbox', { name: 'email' }),
    send: screen.getByRole('button', { name: 'send' })
  };
}

async function renderReady(locale: Locale = 'en') {
  const turnstile = installTurnstile();
  const form = await renderForm(locale);
  fireEvent.load(form.script());
  await waitFor(() => expect(turnstile.provider.options).toBeDefined());
  const options = () => {
    if (!turnstile.provider.options) throw new Error('not rendered');
    return turnstile.provider.options;
  };
  return { ...form, api: turnstile.api, options };
}

it('renders hidden until interaction and executes only on demand', async () => {
  document.documentElement.dataset.theme = 'dark';
  const { api, options, email, view } = await renderReady('es');
  expect(options()).toMatchObject({
    sitekey: 'site-key',
    appearance: 'interaction-only',
    execution: 'execute',
    size: 'flexible',
    theme: 'dark',
    language: 'es'
  });
  expect(api.execute).not.toHaveBeenCalled();
  // Nothing but the announcement, the input and the button lives in the form.
  expect(view.container.contains(api.render.mock.calls[0]?.[0] ?? null)).toBe(false);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.focus(email);
  fireEvent.blur(email);
  fireEvent.focus(email);
  expect(api.execute).toHaveBeenCalledExactlyOnceWith('widget');
});

it.each([
  ['en', 'captchaDialogLogin'],
  ['pt-BR', 'captchaDialogLogin'],
  ['es', 'captchaDialogLogin']
] as const)(
  'shows the challenge in a titled dialog only while needed (%s)',
  async (locale, key) => {
    const { options, email, send, i18n } = await renderReady(locale);
    act(() => email.focus());
    fireEvent.click(send);
    act(() => options()['before-interactive-callback']());
    const dialog = await screen.findByRole('dialog', { name: i18n.t('auth.captchaDialogTitle') });
    expect(dialog.textContent).toContain(i18n.t(`auth.${key}`));
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    const cancel = screen.getByRole('button', { name: i18n.t('auth.captchaCancel') });
    act(() => cancel.focus());
    fireEvent.keyDown(cancel, { key: 'Tab' });
    expect(document.activeElement).not.toBe(cancel);
    expect(dialog.contains(document.activeElement)).toBe(true);
    act(() => {
      options()['after-interactive-callback']();
      options().callback('token');
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(send));
  }
);

it('keeps an early submit waiting until the token arrives', async () => {
  const { api, options, send, submitted, status, i18n } = await renderReady();
  fireEvent.click(send);
  expect(api.execute).toHaveBeenCalledOnce();
  expect(status.textContent).toBe(i18n.t('auth.captchaLoading'));
  expect(submitted).not.toHaveBeenCalled();
  act(() => options().callback('token'));
  await waitFor(() => expect(submitted).toHaveBeenCalledWith({ captchaToken: 'token' }));
  expect(status.textContent).toBe('');
});

it.each([
  ['error-callback', 'captchaFailed'],
  ['unsupported-callback', 'captchaFailed'],
  ['expired-callback', 'captchaExpired'],
  ['timeout-callback', 'captchaExpired']
] as const)('shows an inline error on %s, resets and allows a retry', async (callback, key) => {
  const { api, options, send, submitted, status, i18n } = await renderReady();
  fireEvent.click(send);
  act(() => options()['before-interactive-callback']());
  act(() => options()[callback]());
  await waitFor(() => expect(submitted).toHaveBeenCalledWith(null));
  expect(status.textContent).toBe(i18n.t(`auth.${key}`));
  expect(status.getAttribute('aria-live')).toBe('polite');
  expect(api.reset).toHaveBeenCalledWith('widget');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(send);
  expect(api.execute).toHaveBeenCalledTimes(2);
  act(() => options().callback('retry'));
  await waitFor(() => expect(submitted).toHaveBeenLastCalledWith({ captchaToken: 'retry' }));
  expect(status.textContent).toBe('');
});

it.each(['Cancel', 'Escape'])('abandons the waiting submit without an error on %s', async (how) => {
  const { api, options, send, submitted, status } = await renderReady();
  fireEvent.click(send);
  act(() => options()['before-interactive-callback']());
  const dialog = await screen.findByRole('dialog');
  if (how === 'Escape') fireEvent.keyDown(dialog, { key: 'Escape' });
  else fireEvent.click(screen.getByRole('button', { name: how }));
  await waitFor(() => expect(submitted).toHaveBeenCalledWith(null));
  expect(api.reset).toHaveBeenCalledWith('widget');
  expect(status.textContent).toBe('');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(send));
});

it('defers an interactive challenge found on focus until the submit', async () => {
  const { api, options, email, send, submitted, status } = await renderReady();
  act(() => email.focus());
  act(() => options()['before-interactive-callback']());
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(email);
  expect(status.textContent).toBe('');
  fireEvent.click(send);
  await screen.findByRole('dialog');
  // The challenge already running is the one shown: no second run, no reset.
  expect(api.execute).toHaveBeenCalledOnce();
  expect(api.reset).not.toHaveBeenCalled();
  act(() => options().callback('token'));
  await waitFor(() => expect(submitted).toHaveBeenCalledWith({ captchaToken: 'token' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(send));
});

it.each([
  'error-callback',
  'unsupported-callback',
  'expired-callback',
  'timeout-callback'
] as const)(
  'resets silently on %s with no submit waiting and runs again on submit',
  async (callback) => {
    const { api, options, email, send, submitted, status } = await renderReady();
    act(() => email.focus());
    act(() => options()['before-interactive-callback']());
    act(() => options()[callback]());
    expect(status.textContent).toBe('');
    expect(api.reset).toHaveBeenCalledWith('widget');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(send);
    expect(api.execute).toHaveBeenCalledTimes(2);
    // The stale challenge is gone: the dialog waits for the new run to ask for interaction.
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => options()['before-interactive-callback']());
    await screen.findByRole('dialog');
    act(() => options().callback('token'));
    await waitFor(() => expect(submitted).toHaveBeenCalledWith({ captchaToken: 'token' }));
  }
);

it('announces loading only while a submit is waiting', async () => {
  const { email, send, status, i18n } = await renderReady();
  act(() => email.focus());
  expect(status.textContent).toBe('');
  fireEvent.click(send);
  expect(status.textContent).toBe(i18n.t('auth.captchaLoading'));
});

it('renders again in the new theme and carries the run over', async () => {
  document.documentElement.dataset.theme = 'light';
  const { api, options, email, send } = await renderReady();
  act(() => email.focus());
  act(() => options()['before-interactive-callback']());
  document.documentElement.dataset.theme = 'dark';
  await waitFor(() => expect(options().theme).toBe('dark'));
  expect(api.remove).toHaveBeenCalledWith('widget');
  await waitFor(() => expect(api.execute).toHaveBeenCalledTimes(2));
  // The removed widget's challenge must not open an empty dialog.
  fireEvent.click(send);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('wraps Shift+Tab from the challenge to Cancel', async () => {
  const user = userEvent.setup();
  const { options, send, i18n } = await renderReady();
  fireEvent.click(send);
  act(() => options()['before-interactive-callback']());
  const dialog = await screen.findByRole('dialog');
  const cancel = screen.getByRole('button', { name: i18n.t('auth.captchaCancel') });
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  await user.tab({ shift: true });
  expect(document.activeElement).toBe(cancel);
});

it('runs a focus that happened while the script was still loading', async () => {
  const { api } = installTurnstile();
  const form = await renderForm();
  fireEvent.focus(form.email);
  expect(api.execute).not.toHaveBeenCalled();
  fireEvent.load(form.script());
  await waitFor(() => expect(api.execute).toHaveBeenCalledOnce());
});

it('removes the widget on unmount', async () => {
  const { api, view } = await renderReady();
  view.unmount();
  expect(api.remove).toHaveBeenCalledWith('widget');
});

it('shows the unavailable message and fails a waiting submit when the script fails', async () => {
  const { script, send, submitted, status, i18n } = await renderForm();
  expect(status.textContent).toBe('');
  const hidden = [...status.classList];
  fireEvent.click(send);
  expect(status.textContent).toBe(i18n.t('auth.captchaLoading'));
  fireEvent.error(script());
  await waitFor(() => expect(submitted).toHaveBeenCalledWith(null));
  expect(status.textContent).toBe(i18n.t('auth.captchaError'));
  expect(hidden.every((name) => status.classList.contains(name))).toBe(false);
});

it('shows the unavailable message when the script stalls past the timeout', async () => {
  vi.useFakeTimers();
  const { status, i18n } = await renderForm();
  act(() => {
    vi.advanceTimersByTime(15000);
  });
  expect(status.textContent).toBe(i18n.t('auth.captchaError'));
});

it('renders no widget or status when disabled', () => {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '');
  const view = render(
    <TurnstileWidget
      purpose="login"
      submitRef={{ current: null }}
      waiting={false}
      attach={() => () => {}}
      onToken={() => {}}
      onFailure={() => false}
      onUnavailable={() => {}}
    />
  );
  expect(view.container.childElementCount).toBe(0);
  expect(document.querySelector('script[src*="turnstile"]')).toBeNull();
});
