import * as stylex from '@stylexjs/stylex';
import { useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { PrivacyLink } from '../../components/ui/PrivacyLink/PrivacyLink';
import { TextField } from '../../components/ui/TextField/TextField';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TurnstileWidget } from '../../components/ui/TurnstileWidget/TurnstileWidget';
import { useCaptcha } from '../../lib/captcha';
import { getBrowserClient } from '../../lib/supabase/client';
import { useHydrated } from '../../lib/use-hydrated';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { pageRunway } from '../../components/ui/StickyHeader/page-runway.styles';
import { chromeStyles as styles } from './auth-chrome.styles';
import { normalizeReturnPath } from './return-path';

type ForgotPasswordProps = { next?: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isRetryableFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (typeof error !== 'object' || error === null) return false;

  const name = 'name' in error && typeof error.name === 'string' ? error.name : '';
  const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined;
  return (
    name === 'AuthRetryableFetchError' || status === 429 || (status !== undefined && status >= 500)
  );
}

function isCaptchaRejection(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'captcha_failed'
  );
}

export function ForgotPassword({ next: returnPath }: ForgotPasswordProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const next = normalizeReturnPath(returnPath);
  const ready = useHydrated();
  const [busy, setBusy] = useState(false);
  const [emailInvalid, setEmailInvalid] = useState(false);
  const [requestFailed, setRequestFailed] = useState(false);
  const [captchaRejected, setCaptchaRejected] = useState(false);
  const { submitRef, ...captcha } = useCaptcha();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const emailValue = new FormData(event.currentTarget).get('email');
    const email = typeof emailValue === 'string' ? emailValue.trim() : '';
    if (!EMAIL_PATTERN.test(email)) {
      setEmailInvalid(true);
      return;
    }

    setBusy(true);
    setCaptchaRejected(false);
    setEmailInvalid(false);
    setRequestFailed(false);
    const captchaOptions = await captcha.getAuthOptions();
    // The widget already shows why there is no token.
    if (!captchaOptions) {
      setBusy(false);
      return;
    }
    try {
      // Add each production origin's /auth/callback URL to the Supabase Auth redirect allow-list.
      const redirectTo = new URL(
        '/auth/callback?next=/reset-password',
        window.location.origin
      ).toString();
      const { error } = await getBrowserClient().auth.resetPasswordForEmail(email, {
        redirectTo,
        ...captchaOptions
      });
      captcha.reset();
      // No email was sent: stay on the form. Same error whatever the account state.
      if (isCaptchaRejection(error)) {
        setCaptchaRejected(true);
        setBusy(false);
        return;
      }
      if (error && isRetryableFailure(error)) {
        setRequestFailed(true);
        setBusy(false);
        return;
      }
    } catch (error) {
      captcha.reset();
      if (isCaptchaRejection(error)) {
        setCaptchaRejected(true);
        setBusy(false);
        return;
      }
      if (isRetryableFailure(error)) {
        setRequestFailed(true);
        setBusy(false);
        return;
      }
    }

    await navigate({
      to: '/login',
      search: { reset: 'sent', ...(returnPath ? { next } : {}) }
    });
  }

  return (
    <>
      <main {...stylex.props(styles.page, pageRunway.privacyLink)}>
        <TopBar
          titleAs="p"
          title={t('auth.forgotBarTitle')}
          back={{ to: '/login', search: returnPath ? { next } : undefined, label: t('auth.back') }}
        />
        <form onSubmit={(event) => void submit(event)} {...stylex.props(styles.form)}>
          <div {...stylex.props(styles.content)}>
            <h1 {...stylex.props(styles.title)}>{t('auth.forgotTitle')}</h1>
            <p {...stylex.props(styles.body)}>{t('auth.forgotDescription')}</p>
            <TextField
              id="forgot-email"
              name="email"
              type="email"
              label={t('auth.emailAddress')}
              placeholder={t('auth.loginEmailPlaceholder')}
              autoComplete="email"
              required
              disabled={!ready || busy}
              helper={t('auth.forgotEmailNote')}
              error={emailInvalid ? t('auth.forgotInvalidEmail') : undefined}
              onChange={() => setEmailInvalid(false)}
              onFocus={captcha.prepare}
            />
            {captchaRejected && (
              <p role="alert" {...stylex.props(styles.error)}>
                {t('auth.captchaRetry')}
              </p>
            )}
            {requestFailed && (
              <p role="alert" {...stylex.props(styles.error)}>
                {t('auth.forgotFailed')}
              </p>
            )}
          </div>
          <StickyActions>
            <Button
              ref={submitRef}
              type="submit"
              disabled={!ready}
              busy={busy}
              focusableWhenDisabled={captcha.enabled}
            >
              {t(captcha.waiting ? 'auth.captchaWaiting' : 'auth.forgotSubmit')}
            </Button>
            <TurnstileWidget {...captcha.widgetProps} purpose="reset" />
            <ButtonLink
              to="/login"
              search={returnPath ? { next } : undefined}
              variant="ghost"
              size="md"
            >
              {t('auth.backToSignIn')}
            </ButtonLink>
          </StickyActions>
        </form>
      </main>
      <PrivacyLink />
    </>
  );
}
