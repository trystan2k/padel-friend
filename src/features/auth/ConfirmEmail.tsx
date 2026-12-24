import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccountPrompt } from '../../components/ui/AccountPrompt/AccountPrompt';
import { Button } from '../../components/ui/Button/Button';
import { Icon } from '../../components/ui/Icon/Icon';
import { Stepper } from '../../components/ui/Stepper/Stepper';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { textLinkProps } from '../../components/ui/TextLink/TextLink';
import { TurnstileWidget } from '../../components/ui/TurnstileWidget/TurnstileWidget';
import { useCaptcha } from '../../lib/captcha';
import { getBrowserClient } from '../../lib/supabase/client';
import { chromeStyles } from './auth-chrome.styles';
import { isCaptchaRejection, isRetryableFailure } from './auth-errors';
import { styles } from './confirm-email.styles';
import {
  EMAIL_LINK_LIFETIME_HOURS,
  RESEND_COOLDOWN_SECONDS,
  signupRedirectTo
} from './signup-email';

type ConfirmEmailProps = {
  email: string;
  /** Sanitized return path, carried by the emailed link. */
  next: string;
  onChangeEmail: () => void;
};

type ResendResult = 'auth.confirmResent' | 'auth.confirmResendFailed' | 'auth.captchaRetry';

const STEP_KEYS = ['auth.confirmStepOpen', 'auth.confirmStepTap', 'auth.confirmStepReturn'];

const cooldownDeadline = () => Date.now() + RESEND_COOLDOWN_SECONDS * 1000;

// Computed from a deadline, so a throttled background tab is right again on its next tick.
function useCountdown() {
  const [deadline, setDeadline] = useState(cooldownDeadline);
  const [now, setNow] = useState(() => Date.now());
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const running = seconds > 0;
  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  function restart() {
    setNow(Date.now());
    setDeadline(cooldownDeadline());
  }
  return { seconds, restart };
}

const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function ConfirmEmail({ email, next, onChangeEmail }: ConfirmEmailProps) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ResendResult | null>(null);
  const { seconds, restart } = useCountdown();
  const { submitRef, ...captcha } = useCaptcha();

  // The screen replaces the form in place: moving focus announces it.
  useEffect(() => heading.current?.focus(), []);

  async function resend() {
    if (busy || seconds > 0) return;
    setBusy(true);
    setResult(null);
    const captchaOptions = await captcha.getAuthOptions();
    // The widget already shows why there is no token.
    if (!captchaOptions) {
      setBusy(false);
      return;
    }
    let failure: unknown;
    try {
      const { error } = await getBrowserClient().auth.resend({
        type: 'signup',
        email,
        options: {
          emailRedirectTo: signupRedirectTo(window.location.origin, next),
          ...captchaOptions
        }
      });
      failure = error;
    } catch (error) {
      failure = error;
    }
    captcha.reset();
    setBusy(false);
    if (isCaptchaRejection(failure)) setResult('auth.captchaRetry');
    else if (isRetryableFailure(failure)) setResult('auth.confirmResendFailed');
    else {
      // Same message for any other outcome: it says nothing about the account.
      setResult('auth.confirmResent');
      restart();
    }
  }

  const failed = result !== null && result !== 'auth.confirmResent';
  return (
    <>
      <div {...stylex.props(chromeStyles.content)}>
        <Stepper current={1} total={3} label={t('auth.accountStep')} />
        <span {...stylex.props(styles.badge)}>
          <span {...stylex.props(styles.badgeIcon)}>
            <Icon name="mail-check" />
          </span>
        </span>
        <h1
          ref={heading}
          tabIndex={-1}
          {...stylex.props(chromeStyles.title, chromeStyles.headingFocus)}
        >
          {t('auth.confirmTitle')}
        </h1>
        <p {...stylex.props(chromeStyles.body)}>{t('auth.confirmBody')}</p>
        <div {...stylex.props(styles.emailCard)}>
          <span {...stylex.props(styles.emailIcon)}>
            <Icon name="at-sign" />
          </span>
          <span {...stylex.props(styles.email)}>
            {/* A break before the @ keeps a short address from being cut mid-word. */}
            {email.slice(0, email.lastIndexOf('@'))}
            <wbr />
            {email.slice(email.lastIndexOf('@'))}
          </span>
          <button
            type="button"
            aria-label={t('auth.confirmChangeLabel')}
            onClick={onChangeEmail}
            {...textLinkProps(styles.change)}
          >
            {t('auth.confirmChange')}
          </button>
        </div>
        <ol {...stylex.props(styles.steps)}>
          {STEP_KEYS.map((key, index) => (
            <li key={key} {...stylex.props(styles.step)}>
              <span aria-hidden="true" {...stylex.props(styles.stepNumber)}>
                {index + 1}
              </span>
              <span {...stylex.props(styles.stepText)}>{t(key)}</span>
            </li>
          ))}
        </ol>
        <div {...stylex.props(styles.tip)}>
          <span {...stylex.props(styles.tipIcon)}>
            <Icon name="info" />
          </span>
          <p {...stylex.props(styles.tipText)}>{t('auth.confirmSpamTip')}</p>
        </div>
        <AccountPrompt
          text={t('auth.confirmPrompt')}
          action={t('auth.signupSignIn')}
          to="/login"
          search={{ next }}
          xstyle={styles.prompt}
        />
      </div>
      <StickyActions helper={t('auth.confirmExpiry', { count: EMAIL_LINK_LIFETIME_HOURS })}>
        <output
          {...stylex.props(result === 'auth.confirmResent' ? styles.sent : chromeStyles.srOnly)}
        >
          {result === 'auth.confirmResent' && t(result)}
        </output>
        {failed && (
          <p role="alert" {...stylex.props(chromeStyles.error, styles.failed)}>
            {t(result)}
          </p>
        )}
        <Button
          ref={submitRef}
          variant="ghost"
          size="md"
          disabled={seconds > 0}
          busy={busy}
          focusableWhenDisabled
          onFocus={captcha.prepare}
          onClick={() => void resend()}
          xstyle={seconds > 0 && styles.coolingDown}
        >
          {captcha.waiting
            ? t('auth.captchaWaiting')
            : seconds > 0
              ? t('auth.confirmResendIn', { time: formatTime(seconds) })
              : t('auth.confirmResend')}
        </Button>
        <TurnstileWidget {...captcha.widgetProps} purpose="resend" />
      </StickyActions>
    </>
  );
}
