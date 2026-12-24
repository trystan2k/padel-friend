/** Lifetime of the emailed link. Must equal `otp_expiry` in Auth (config.toml and hosted). */
export const EMAIL_LINK_LIFETIME_HOURS = 1;
/** Matches Auth's minimum interval between two emails to the same address. */
export const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Where the sign-up email link lands. `next` is always present: the email template appends
 * `&token_hash=…` to this URL, so it needs a query string.
 */
export function signupRedirectTo(origin: string, next: string): string {
  const url = new URL('/auth/callback', origin);
  url.searchParams.set('next', next);
  return url.toString();
}
