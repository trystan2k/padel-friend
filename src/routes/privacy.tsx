import { createFileRoute } from '@tanstack/react-router';
import { privacyDocumentTitle } from '../features/privacy/privacy-content';
import { PrivacyPolicy } from '../features/privacy/PrivacyPolicy';
import { createI18n, resolveLocale } from '../i18n/config';

// Public on purpose: no auth guard, so the policy stays reachable signed out (Google OAuth
// consent screen, sign-in pages) and signed in.
export const Route = createFileRoute('/privacy')({
  component: PrivacyPolicy,
  head: ({ match }) => ({
    meta: [{ title: privacyDocumentTitle(createI18n(resolveLocale(match.context.locale)).t) }]
  })
});
