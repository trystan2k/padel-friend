import en from '../../locales/en/translation.json';
import ptBR from '../../locales/pt-BR/translation.json';
import es from '../../locales/es/translation.json';

export type PushCategory = 'community' | 'matches' | 'results' | 'rankings' | 'leagues';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What varies between pushes. Nothing here may carry a name, score, venue, level or community. */
export type PushDetail = {
  /** Notice kind, or `test`. An unknown or missing kind gets the generic title. */
  kind?: string | null;
  /** A push for the same subject replaces the earlier one. */
  subject?: string | null;
  test?: boolean;
};

export function pushPayload(
  notificationId: string,
  category: PushCategory,
  locale: string,
  { kind, subject, test }: PushDetail = {}
): string {
  if (!uuidPattern.test(notificationId)) throw new Error('PUSH_INVALID_ID');
  const { message, titles } = (locale === 'pt-BR' ? ptBR : locale === 'es' ? es : en).push;
  if (!Object.hasOwn(message, category)) throw new Error('PUSH_INVALID_CATEGORY');
  const kindTitles: Record<string, string> = titles;
  const title =
    kind && Object.hasOwn(kindTitles, kind) ? kindTitles[kind] : message[category].title;
  // Version stays 1: installed workers ignore the optional fields.
  return JSON.stringify({
    version: 1,
    notificationId,
    category,
    title,
    body: message[category].body,
    ...(subject && uuidPattern.test(subject) && { subject }),
    ...(test && { test })
  });
}

export function classifyPushResponse(
  status: number
): 'accepted' | 'expired' | 'pending' | 'failed' | 'unavailable' {
  if (status >= 200 && status < 300) return 'accepted';
  if (status === 404 || status === 410) return 'expired';
  if (status === 401 || status === 403) return 'unavailable';
  if (status === 429 || status >= 500) return 'pending';
  return 'failed';
}

export function pushRetrySeconds(
  attempt: number,
  retryAfter: string | null,
  now = Date.now(),
  random = Math.random
): number {
  const seconds =
    retryAfter === null
      ? NaN
      : /^\d+$/.test(retryAfter)
        ? Number(retryAfter)
        : (Date.parse(retryAfter) - now) / 1000;
  const backoff = Math.min(21600, 300 * 2 ** Math.max(0, Math.min(6, attempt) - 1));
  return Math.min(
    21600,
    Math.max(
      1,
      Math.round(
        Number.isFinite(seconds) ? Math.max(seconds, backoff) : backoff * (0.8 + random() * 0.4)
      )
    )
  );
}
