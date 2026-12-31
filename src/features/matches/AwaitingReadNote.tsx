import { useTranslation } from 'react-i18next';

/** Says why the actions are held while the match is read again. */
export function AwaitingReadNote() {
  const { t } = useTranslation();
  return <output aria-live="polite">{t('loading')}</output>;
}
