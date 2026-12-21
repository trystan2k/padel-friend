import { useCallback, useRef, useState, type RefObject } from 'react';

// Cloudflare Turnstile is opt-in: with no public site key (local dev, TEST stack) no widget
// renders, no token is sent and the CSP gains no Turnstile origin. The matching secret lives only
// in the Supabase Auth settings (see INITIAL_SETUP.md), never in a VITE_ variable.
export function getTurnstileSiteKey(): string | undefined {
  const key = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  return typeof key === 'string' && key.trim() ? key.trim() : undefined;
}

/** Options to merge into a supabase.auth call; empty when captcha is off. */
export type CaptchaAuthOptions = { captchaToken?: string };

/** What a rendered widget lets the hook do with it. */
export type CaptchaController = { execute: () => void; reset: () => void };

export type CaptchaWidgetProps = {
  submitRef: RefObject<HTMLButtonElement | null>;
  /** A submit is waiting for the token: only then may the widget show or announce anything. */
  waiting: boolean;
  attach: (controller: CaptchaController) => () => void;
  onToken: (token: string) => void;
  /** Error, expiry or a cancelled challenge: no token. True if a submit was waiting for it. */
  onFailure: () => boolean;
  /** The provider script never arrived, so no run can start. */
  onUnavailable: () => void;
};

export type CaptchaState = {
  enabled: boolean;
  /** For the submit button: focus returns to it when the challenge dialog closes. */
  submitRef: RefObject<HTMLButtonElement | null>;
  /** A submit is waiting for the token. */
  waiting: boolean;
  /** Starts the challenge ahead of the submit; only the first call per token does anything. */
  prepare: () => void;
  /** Resolves once a token is ready, or `null` when this attempt cannot get one. */
  getAuthOptions: () => Promise<CaptchaAuthOptions | null>;
  /** Tokens are single-use: call after every submit attempt. */
  reset: () => void;
  widgetProps: CaptchaWidgetProps;
};

type Pending = {
  promise: Promise<CaptchaAuthOptions | null>;
  resolve: (options: CaptchaAuthOptions | null) => void;
};

export function useCaptcha(): CaptchaState {
  const enabled = getTurnstileSiteKey() !== undefined;
  const [waiting, setWaiting] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const controllerRef = useRef<CaptchaController | null>(null);
  const tokenRef = useRef<string | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const preparedRef = useRef(false);
  const runningRef = useRef(false);
  const unavailableRef = useRef(false);

  const settle = useCallback((token: string | null) => {
    tokenRef.current = token;
    runningRef.current = false;
    const pending = pendingRef.current;
    pendingRef.current = null;
    setWaiting(false);
    pending?.resolve(token ? { captchaToken: token } : null);
    return pending !== null;
  }, []);

  // With no widget attached yet (script still loading) `attach` starts the run.
  const run = useCallback(() => {
    preparedRef.current = true;
    if (runningRef.current) return;
    runningRef.current = true;
    controllerRef.current?.execute();
  }, []);

  const attach = useCallback((controller: CaptchaController) => {
    controllerRef.current = controller;
    unavailableRef.current = false;
    if (runningRef.current) controller.execute();
    return () => {
      if (controllerRef.current !== controller) return;
      controllerRef.current = null;
      // Its expiry can no longer be reported, so the token cannot be trusted.
      tokenRef.current = null;
      preparedRef.current = false;
    };
  }, []);

  const onFailure = useCallback(() => settle(null), [settle]);
  const onUnavailable = useCallback(() => {
    unavailableRef.current = true;
    settle(null);
  }, [settle]);

  const prepare = useCallback(() => {
    if (enabled && !preparedRef.current) run();
  }, [enabled, run]);

  const getAuthOptions = useCallback((): Promise<CaptchaAuthOptions | null> => {
    if (!enabled) return Promise.resolve({});
    if (tokenRef.current) return Promise.resolve({ captchaToken: tokenRef.current });
    if (unavailableRef.current) return Promise.resolve(null);
    if (pendingRef.current) return pendingRef.current.promise;
    let resolve!: Pending['resolve'];
    const promise = new Promise<CaptchaAuthOptions | null>((done) => {
      resolve = done;
    });
    pendingRef.current = { promise, resolve };
    setWaiting(true);
    run();
    return promise;
  }, [enabled, run]);

  const reset = useCallback(() => {
    tokenRef.current = null;
    preparedRef.current = false;
    runningRef.current = false;
    controllerRef.current?.reset();
  }, []);

  return {
    enabled,
    submitRef,
    waiting,
    prepare,
    getAuthOptions,
    reset,
    widgetProps: { submitRef, waiting, attach, onToken: settle, onFailure, onUnavailable }
  };
}
