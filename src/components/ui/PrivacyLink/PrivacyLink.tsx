import { useTranslation } from 'react-i18next';
import { TextAnchor } from '../TextLink/TextLink';

/** The public homepage's link to the policy, with the same literal URL Google OAuth Branding uses. */
export function PrivacyLink() {
  const { t } = useTranslation();
  return <TextAnchor href="/privacy">{t('auth.privacyLink')}</TextAnchor>;
}
