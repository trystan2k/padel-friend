/** No email was sent, and trying again later may work: network, rate limit or server failure. */
export function isRetryableFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (typeof error !== 'object' || error === null) return false;

  const name = 'name' in error && typeof error.name === 'string' ? error.name : '';
  const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined;
  return (
    name === 'AuthRetryableFetchError' || status === 429 || (status !== undefined && status >= 500)
  );
}

export function isCaptchaRejection(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'captcha_failed'
  );
}
