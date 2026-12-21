import { Dialog } from '@base-ui/react/dialog';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getTurnstileSiteKey, type CaptchaWidgetProps } from '../../lib/captcha';
import { Button } from './Button';
import { styles } from './turnstile-widget.styles';

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      appearance: 'interaction-only';
      execution: 'execute';
      size: 'flexible';
      theme: 'light' | 'dark' | 'auto';
      language: string;
      retry: 'never';
      'refresh-expired': 'never';
      'refresh-timeout': 'never';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
      'timeout-callback': () => void;
      'unsupported-callback': () => void;
      'before-interactive-callback': () => void;
      'after-interactive-callback': () => void;
    }
  ) => string;
  execute: (widgetId: string) => void;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptPromise: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile unavailable'));
    script.onerror = () => {
      scriptPromise = undefined;
      reject(new Error('turnstile failed to load'));
    };
    document.head.append(script);
  });
  return scriptPromise;
}

// 'unavailable' = the provider script failed or stalled before the widget rendered.
type WidgetStatus = 'idle' | 'loading' | 'error' | 'expired' | 'unavailable';

const STATUS_KEYS = {
  loading: 'auth.captchaLoading',
  error: 'auth.captchaFailed',
  expired: 'auth.captchaExpired',
  unavailable: 'auth.captchaError'
} as const;

const DESCRIPTION_KEYS = {
  login: 'auth.captchaDialogLogin',
  signup: 'auth.captchaDialogSignup',
  reset: 'auth.captchaDialogReset'
} as const;

const LOAD_TIMEOUT_MS = 15000;

type Purpose = keyof typeof DESCRIPTION_KEYS;
type MountProps = CaptchaWidgetProps & { siteKey: string; purpose: Purpose };

function TurnstileMount({
  siteKey,
  purpose,
  submitRef,
  attach,
  onToken,
  onFailure,
  onUnavailable
}: MountProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  // State, not a ref: the dialog portal mounts its content after this component's first effects.
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const challengeRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<() => void>(() => {});
  const [status, setStatus] = useState<WidgetStatus>('loading');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!container) return undefined;
    let widgetId: string | undefined;
    let detach: (() => void) | undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setStatus('unavailable');
      onUnavailable();
    }, LOAD_TIMEOUT_MS);
    loadTurnstile()
      .then((turnstile) => {
        if (cancelled) return;
        window.clearTimeout(timer);
        const fail = (next: 'error' | 'expired') => {
          if (widgetId) turnstile.reset(widgetId);
          setOpen(false);
          setStatus(next);
          onFailure();
        };
        const theme = document.documentElement.dataset.theme;
        widgetId = turnstile.render(container, {
          sitekey: siteKey,
          appearance: 'interaction-only',
          execution: 'execute',
          size: 'flexible',
          theme: theme === 'light' || theme === 'dark' ? theme : 'auto',
          language,
          // Retries and refreshes would run behind the user's back; the next submit runs again.
          retry: 'never',
          'refresh-expired': 'never',
          'refresh-timeout': 'never',
          callback: (token) => {
            setOpen(false);
            setStatus('idle');
            onToken(token);
          },
          'expired-callback': () => fail('expired'),
          'timeout-callback': () => fail('expired'),
          'error-callback': () => fail('error'),
          'unsupported-callback': () => fail('error'),
          'before-interactive-callback': () => setOpen(true),
          'after-interactive-callback': () => setOpen(false)
        });
        const rendered = widgetId;
        const reset = () => {
          turnstile.reset(rendered);
          setOpen(false);
          setStatus('idle');
        };
        cancelRef.current = () => {
          reset();
          onFailure();
        };
        setStatus('idle');
        detach = attach({
          execute: () => {
            setStatus('loading');
            turnstile.execute(rendered);
          },
          reset
        });
      })
      .catch(() => {
        if (cancelled) return;
        window.clearTimeout(timer);
        setStatus('unavailable');
        onUnavailable();
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      detach?.();
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [container, siteKey, language, attach, onToken, onFailure, onUnavailable]);

  const visible = status === 'error' || status === 'expired' || status === 'unavailable';
  return (
    <>
      <output aria-live="polite" {...stylex.props(visible ? styles.error : styles.visuallyHidden)}>
        {status === 'idle' ? '' : t(STATUS_KEYS[status])}
      </output>
      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) cancelRef.current();
        }}
        disablePointerDismissal
      >
        <Dialog.Portal keepMounted>
          {open && <Dialog.Backdrop {...stylex.props(styles.backdrop)} />}
          <Dialog.Popup
            initialFocus={challengeRef}
            finalFocus={submitRef}
            {...stylex.props(styles.popup, !open && styles.popupClosed)}
          >
            <div {...stylex.props(styles.head)}>
              <Dialog.Title {...stylex.props(styles.title)}>
                {t('auth.captchaDialogTitle')}
              </Dialog.Title>
              <Dialog.Description {...stylex.props(styles.description)}>
                {t(DESCRIPTION_KEYS[purpose])}
              </Dialog.Description>
            </div>
            <div ref={challengeRef} tabIndex={-1} {...stylex.props(styles.challenge)}>
              <div ref={setContainer} />
            </div>
            <Dialog.Close
              render={<Button variant="secondary" size="large" />}
              // The challenge sits in a closed shadow root the focus trap cannot see, so wrap
              // forward Tab back to it by hand.
              onKeyDown={(event) => {
                if (event.key !== 'Tab' || event.shiftKey) return;
                event.preventDefault();
                challengeRef.current?.focus();
              }}
            >
              {t('auth.captchaCancel')}
            </Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

/** Renders nothing unless a Turnstile site key is configured. */
export function TurnstileWidget({ purpose, ...props }: CaptchaWidgetProps & { purpose: Purpose }) {
  const siteKey = getTurnstileSiteKey();
  if (!siteKey) return null;
  return <TurnstileMount siteKey={siteKey} purpose={purpose} {...props} />;
}
