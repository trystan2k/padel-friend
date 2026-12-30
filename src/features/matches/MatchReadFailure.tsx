import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import { matchesStyles as s } from './matches.styles';

/** The screen of a match that can't be read, on every page of the match. */
export function MatchUnavailable({
  loadError,
  onRetry
}: {
  loadError: boolean;
  onRetry: () => void | Promise<void>;
}) {
  const { t } = useTranslation();
  return (
    <main {...stylex.props(s.page)}>
      {loadError ? (
        <LoadError title={t('matches.error')} headingLevel={1} onRetry={onRetry} />
      ) : (
        <output>{t('matches.unavailable')}</output>
      )}
      <TextLink to="/matches">{t('matches.back')}</TextLink>
    </main>
  );
}

/** The caller's own place could not be read. */
export function MatchRegistrationLoadError({ onRetry }: { onRetry: () => void | Promise<void> }) {
  const { t } = useTranslation();
  return (
    <section
      role="alert"
      aria-labelledby="match-registration-error-heading"
      {...stylex.props(shell.card)}
    >
      <h2 id="match-registration-error-heading" {...stylex.props(shell.title)}>
        {t('matchRegistration.loadError.title')}
      </h2>
      <p {...stylex.props(shell.copy)}>{t('matchRegistration.loadError.body')}</p>
      <Button onClick={onRetry}>{t('matchRegistration.loadError.retry')}</Button>
    </section>
  );
}
