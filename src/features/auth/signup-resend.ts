import { getBrowserClient } from '../../lib/supabase/client';
import type { CaptchaState } from '../../lib/captcha';
import { isCaptchaRejection, isRetryableFailure } from './auth-errors';
import { normalizeReturnPath } from './return-path';
import { signupRedirectTo } from './signup-email';

export type SignupResendOutcome = 'sent' | 'captcha' | 'failed' | 'unavailable';

type ResendCaptcha = Pick<CaptchaState, 'getAuthOptions' | 'reset'>;

/**
 * Sends a fresh sign-up confirmation link. Every outcome other than a captcha or transport
 * failure is reported as `sent`, so the screen never reveals whether an account exists.
 */
export async function resendSignupEmail({
  email,
  next,
  captcha
}: {
  email: string;
  next: string;
  captcha: ResendCaptcha;
}): Promise<SignupResendOutcome> {
  const captchaOptions = await captcha.getAuthOptions();
  // The widget already shows why there is no token.
  if (!captchaOptions) return 'unavailable';
  let failure: unknown;
  try {
    const { error } = await getBrowserClient().auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: signupRedirectTo(window.location.origin, normalizeReturnPath(next)),
        ...captchaOptions
      }
    });
    failure = error;
  } catch (error) {
    failure = error;
  }
  captcha.reset();
  if (isCaptchaRejection(failure)) return 'captcha';
  if (isRetryableFailure(failure)) return 'failed';
  return 'sent';
}
