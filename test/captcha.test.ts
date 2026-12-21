/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTurnstileSiteKey, useCaptcha, type CaptchaAuthOptions } from '../src/lib/captcha';

afterEach(() => {
  vi.unstubAllEnvs();
});

function setup() {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-key');
  const { result } = renderHook(() => useCaptcha());
  const controller = { execute: vi.fn<() => void>(), reset: vi.fn<() => void>() };
  return { result, controller };
}

function request(state: ReturnType<typeof useCaptcha>) {
  const settled: { value?: CaptchaAuthOptions | null } = {};
  let promise!: Promise<CaptchaAuthOptions | null>;
  act(() => {
    promise = state.getAuthOptions();
  });
  void promise.then((value) => {
    settled.value = value;
  });
  return { promise, settled };
}

describe('captcha gating', () => {
  it('is off without a site key: empty options at once and nothing to run', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '');
    expect(getTurnstileSiteKey()).toBeUndefined();
    const { result } = renderHook(() => useCaptcha());
    const execute = vi.fn<() => void>();
    act(() => {
      result.current.widgetProps.attach({ execute, reset: vi.fn<() => void>() });
      result.current.prepare();
    });
    expect(result.current.enabled).toBe(false);
    await expect(result.current.getAuthOptions()).resolves.toEqual({});
    expect(execute).not.toHaveBeenCalled();
  });

  it('runs once on prepare and hands the ready token to the submit', async () => {
    const { result, controller } = setup();
    expect(getTurnstileSiteKey()).toBe('site-key');
    act(() => {
      result.current.widgetProps.attach(controller);
      result.current.prepare();
      result.current.prepare();
    });
    expect(controller.execute).toHaveBeenCalledOnce();
    act(() => result.current.widgetProps.onToken('token-1'));
    await expect(result.current.getAuthOptions()).resolves.toEqual({ captchaToken: 'token-1' });
    expect(controller.execute).toHaveBeenCalledOnce();
  });

  it('makes an early submit wait for the token', async () => {
    const { result, controller } = setup();
    act(() => {
      result.current.widgetProps.attach(controller);
    });
    const { promise, settled } = request(result.current);
    expect(controller.execute).toHaveBeenCalledOnce();
    expect(result.current.waiting).toBe(true);
    await Promise.resolve();
    expect(settled.value).toBeUndefined();
    act(() => result.current.widgetProps.onToken('late'));
    await expect(promise).resolves.toEqual({ captchaToken: 'late' });
    expect(result.current.waiting).toBe(false);
  });

  it('starts a run requested before the widget attached', () => {
    const { result, controller } = setup();
    act(() => {
      result.current.prepare();
    });
    act(() => {
      result.current.widgetProps.attach(controller);
    });
    expect(controller.execute).toHaveBeenCalledOnce();
  });

  it('gives up on failure and runs again on the next submit', async () => {
    const { result, controller } = setup();
    act(() => {
      result.current.widgetProps.attach(controller);
    });
    const first = request(result.current);
    act(() => {
      expect(result.current.widgetProps.onFailure()).toBe(true);
    });
    await expect(first.promise).resolves.toBeNull();
    // A later focus does not restart a failed or cancelled run.
    act(() => result.current.prepare());
    expect(controller.execute).toHaveBeenCalledOnce();
    request(result.current);
    expect(controller.execute).toHaveBeenCalledTimes(2);
  });

  it('forgets the single-use token on reset so the next focus runs again', async () => {
    const { result, controller } = setup();
    act(() => {
      result.current.widgetProps.attach(controller);
      result.current.prepare();
      result.current.widgetProps.onToken('token-1');
      result.current.reset();
    });
    expect(controller.reset).toHaveBeenCalledOnce();
    act(() => result.current.prepare());
    expect(controller.execute).toHaveBeenCalledTimes(2);
  });

  // Nobody tracks a token's expiry once its widget is gone (theme or language change).
  it('drops the stored token when its widget is removed', () => {
    const { result, controller } = setup();
    let detach!: () => void;
    act(() => {
      detach = result.current.widgetProps.attach(controller);
      result.current.prepare();
      result.current.widgetProps.onToken('token-1');
      detach();
      result.current.widgetProps.attach(controller);
    });
    act(() => result.current.prepare());
    expect(controller.execute).toHaveBeenCalledTimes(2);
  });

  it('resolves null without waiting while the provider is unavailable', async () => {
    const { result } = setup();
    const first = request(result.current);
    act(() => result.current.widgetProps.onUnavailable());
    await expect(first.promise).resolves.toBeNull();
    await expect(result.current.getAuthOptions()).resolves.toBeNull();
  });
});
