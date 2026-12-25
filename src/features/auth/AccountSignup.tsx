import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { Divider } from '../../components/ui/Divider/Divider';
import { Icon } from '../../components/ui/Icon/Icon';
import { PasswordField } from '../../components/ui/PasswordField/PasswordField';
import { TextField } from '../../components/ui/TextField/TextField';
import { TurnstileWidget } from '../../components/ui/TurnstileWidget/TurnstileWidget';
import { useCaptcha } from '../../lib/captcha';
import { resolveLocale } from '../../i18n/config';
import { getBrowserClient } from '../../lib/supabase/client';
import { useHydrated } from '../../lib/use-hydrated';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { Stepper } from '../../components/ui/Stepper/Stepper';
import { chromeStyles } from './auth-chrome.styles';
import { ConfirmEmail } from './ConfirmEmail';
import { navigateAfterAuth } from './navigate';
import { PASSWORD_MIN_LENGTH, isPasswordValid } from './password-policy';
import { normalizeReturnPath } from './return-path';
import { signupRedirectTo } from './signup-email';
import { useGoogleSignIn } from './use-google-sign-in';

export function AccountSignup({ next: returnPath }: { next?: string }) {
  const { t, i18n } = useTranslation();
  const next = normalizeReturnPath(returnPath);
  const ready = useHydrated();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  // The submitted address: the confirm screen shows it, and "Change" puts it back in the form.
  const [email, setEmail] = useState('');
  const [confirming, setConfirming] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const [passwordInvalid, setPasswordInvalid] = useState(false);
  const { submitRef, ...captcha } = useCaptcha();

  const signInWithGoogle = useGoogleSignIn({ next, setBusy, setMessage });

  useEffect(() => {
    if (!confirming && email) emailInput.current?.focus();
  }, [confirming, email]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const emailValue = form.get('email');
    const passwordValue = form.get('password');
    const submittedEmail = typeof emailValue === 'string' ? emailValue.trim() : '';
    const password = typeof passwordValue === 'string' ? passwordValue : '';
    if (!submittedEmail) {
      setMessage('auth.signupInvalid');
      return;
    }
    if (!isPasswordValid(password)) {
      setPasswordInvalid(true);
      return;
    }
    setBusy(true);
    setMessage('');
    setPasswordInvalid(false);
    const captchaOptions = await captcha.getAuthOptions();
    // The widget already shows why there is no token.
    if (!captchaOptions) {
      setBusy(false);
      return;
    }
    try {
      const { data, error } = await getBrowserClient().auth.signUp({
        email: submittedEmail,
        password,
        options: {
          emailRedirectTo: signupRedirectTo(window.location.origin, next),
          // Picks the language of the confirmation email (supabase/templates/confirmation.html).
          data: { padel_lang: resolveLocale(i18n.language) },
          ...captchaOptions
        }
      });
      captcha.reset();
      if (error) {
        // Generic errors prevent enumeration; confirmation-enabled Supabase may return synthetic users.
        setMessage('auth.signupFailed');
        setBusy(false);
        return;
      }
      if (!data.session) {
        setEmail(submittedEmail);
        setConfirming(true);
        setBusy(false);
        return;
      }
      navigateAfterAuth(next);
    } catch {
      captcha.reset();
      setMessage('auth.signupFailed');
      setBusy(false);
    }
  }

  return (
    <main {...stylex.props(chromeStyles.page)}>
      <TopBar
        titleAs="p"
        title={t('auth.accountBarTitle')}
        back={{ to: '/login', search: { next }, label: t('auth.back') }}
      />
      {confirming ? (
        <ConfirmEmail email={email} next={next} onChangeEmail={() => setConfirming(false)} />
      ) : (
        <form onSubmit={(event) => void submit(event)} {...stylex.props(chromeStyles.form)}>
          <div {...stylex.props(chromeStyles.content)}>
            <Stepper current={1} total={3} label={t('auth.accountStep')} />
            <h1 {...stylex.props(chromeStyles.title)}>{t('auth.accountTitle')}</h1>
            <p {...stylex.props(chromeStyles.body)}>{t('auth.accountSubtitle')}</p>
            <TextField
              ref={emailInput}
              defaultValue={email}
              id="signup-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              disabled={!ready || busy}
              label={t('auth.emailAddress')}
              placeholder={t('auth.emailPlaceholder')}
              onFocus={captcha.prepare}
            />
            <PasswordField
              id="signup-password"
              name="password"
              autoComplete="new-password"
              required
              disabled={!ready || busy}
              label={t('auth.signupPasswordLabel')}
              helper={t('auth.passwordRequirements', { min: PASSWORD_MIN_LENGTH })}
              placeholder={t('auth.signupPasswordPlaceholder')}
              error={
                passwordInvalid
                  ? t('auth.passwordInvalid', { min: PASSWORD_MIN_LENGTH })
                  : undefined
              }
              onChange={() => setPasswordInvalid(false)}
            />
            {message && (
              <p role="alert" {...stylex.props(chromeStyles.error)}>
                {t(message)}
              </p>
            )}
            <Divider label={t('auth.or')} />
            <Button
              variant="secondary"
              leadingIcon={<Icon name="google" />}
              disabled={!ready}
              busy={busy}
              onClick={() => void signInWithGoogle()}
            >
              {t('signInWithGoogle')}
            </Button>
          </div>
          <StickyActions helper={t('auth.profileFollows')}>
            <Button
              ref={submitRef}
              type="submit"
              disabled={!ready}
              busy={busy}
              focusableWhenDisabled={captcha.enabled}
            >
              {t(captcha.waiting ? 'auth.captchaWaiting' : 'auth.signupSubmit')}
            </Button>
            <TurnstileWidget {...captcha.widgetProps} purpose="signup" />
          </StickyActions>
        </form>
      )}
    </main>
  );
}
