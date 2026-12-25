import * as stylex from '@stylexjs/stylex';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { ButtonAnchor } from '../../components/ui/Button/ButtonLink';
import { Icon } from '../../components/ui/Icon/Icon';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TextField } from '../../components/ui/TextField/TextField';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { TurnstileWidget } from '../../components/ui/TurnstileWidget/TurnstileWidget';
import { useCaptcha } from '../../lib/captcha';
import { useHydrated } from '../../lib/use-hydrated';
import { chromeStyles } from './auth-chrome.styles';
import { ConfirmEmail } from './ConfirmEmail';
import { styles } from './invite-confirmation.styles';
import { normalizeReturnPath, optionalReturnPath } from './return-path';
import { resendSignupEmail } from './signup-resend';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignupLinkExpired({ next }: { next?: string }) {
  const { t } = useTranslation();
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  if (sentEmail) {
    return (
      <main {...stylex.props(chromeStyles.page)}>
        <TopBar titleAs="p" title={t('auth.accountBarTitle')} />
        <ConfirmEmail
          email={sentEmail}
          next={normalizeReturnPath(next)}
          onChangeEmail={() => setSentEmail(null)}
        />
      </main>
    );
  }
  return <ResendForm next={next} onSent={setSentEmail} />;
}

function ResendForm({ next, onSent }: { next?: string; onSent: (email: string) => void }) {
  const { t } = useTranslation();
  const ready = useHydrated();
  const [busy, setBusy] = useState(false);
  const [emailInvalid, setEmailInvalid] = useState(false);
  const [failure, setFailure] = useState<'captcha' | 'failed' | null>(null);
  const { submitRef, ...captcha } = useCaptcha();
  const { next: returnPath } = optionalReturnPath(next);
  const loginQuery = returnPath ? `?next=${encodeURIComponent(returnPath)}` : '';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const value = new FormData(event.currentTarget).get('email');
    const email = typeof value === 'string' ? value.trim() : '';
    if (!EMAIL_PATTERN.test(email)) {
      setEmailInvalid(true);
      return;
    }
    setBusy(true);
    setEmailInvalid(false);
    setFailure(null);
    const outcome = await resendSignupEmail({
      email,
      next: normalizeReturnPath(next),
      captcha
    });
    setBusy(false);
    if (outcome === 'unavailable') return;
    if (outcome === 'captcha') {
      setFailure('captcha');
      return;
    }
    if (outcome === 'failed') {
      setFailure('failed');
      return;
    }
    // Every other outcome is neutral: it never reveals whether the account exists or is confirmed.
    onSent(email);
  }

  return (
    <main {...stylex.props(chromeStyles.page)}>
      <TopBar titleAs="p" title={t('auth.accountBarTitle')} />
      <form onSubmit={(event) => void submit(event)} {...stylex.props(chromeStyles.form)}>
        <div {...stylex.props(chromeStyles.content, chromeStyles.contentTight)}>
          <div {...stylex.props(styles.tileRow)}>
            <div {...stylex.props(styles.tile, styles.tileAmber)}>
              <span {...stylex.props(styles.stateIcon)}>
                <Icon name="triangle-alert" />
              </span>
            </div>
          </div>
          <div {...stylex.props(chromeStyles.heading)}>
            <h1 {...stylex.props(chromeStyles.title)}>{t('auth.confirmLinkExpiredTitle')}</h1>
            <p role="alert" {...stylex.props(chromeStyles.body)}>
              {t('auth.confirmLinkExpired')}
            </p>
          </div>
          <TextField
            id="expired-signup-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            disabled={!ready || busy}
            label={t('auth.emailAddress')}
            placeholder={t('auth.emailPlaceholder')}
            error={emailInvalid ? t('auth.signupInvalid') : undefined}
            onChange={() => setEmailInvalid(false)}
            onFocus={captcha.prepare}
          />
          {failure && (
            <p role="alert" {...stylex.props(chromeStyles.error)}>
              {t(failure === 'captcha' ? 'auth.captchaRetry' : 'auth.confirmResendFailed')}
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
            {t(captcha.waiting ? 'auth.captchaWaiting' : 'auth.confirmResend')}
          </Button>
          <TurnstileWidget {...captcha.widgetProps} purpose="resend" />
          <ButtonAnchor href={`/login${loginQuery}`} variant="secondary">
            {t('auth.loginSubmit')}
          </ButtonAnchor>
        </StickyActions>
      </form>
    </main>
  );
}
