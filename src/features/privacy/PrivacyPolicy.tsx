import * as stylex from '@stylexjs/stylex';
import { publicPageStyles } from '../../components/public-page.styles';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '../../components/ui/AppHeader/AppHeader';
import { Icon } from '../../components/ui/Icon/Icon';
import { TextAnchor, TextLink } from '../../components/ui/TextLink/TextLink';
import {
  PRIVACY_CONTACT_EMAIL,
  PRIVACY_SECTIONS,
  PRIVACY_UPDATED_AT,
  privacyDocumentTitle
} from './privacy-content';
import { styles } from './privacy-policy.styles';

const range = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

export function PrivacyPolicy() {
  const { t, i18n } = useTranslation();
  const updated = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'long',
    timeZone: 'UTC'
  }).format(new Date(PRIVACY_UPDATED_AT));
  // The route head titles the server render; this follows a client-side language switch.
  const documentTitle = privacyDocumentTitle(t);
  useEffect(() => {
    document.title = documentTitle;
  }, [documentTitle]);

  return (
    <div {...stylex.props(publicPageStyles.page)}>
      <AppHeader brand={t('publicHomepage.brand')} xstyle={publicPageStyles.column} />

      <main {...stylex.props(publicPageStyles.column, publicPageStyles.rails, styles.main)}>
        <div {...stylex.props(styles.heading)}>
          <TextLink to="/" xstyle={styles.back}>
            <span {...stylex.props(styles.backIcon)}>
              <Icon name="chevron-left" />
            </span>
            {t('privacy.backHome')}
          </TextLink>
          <h1 {...stylex.props(styles.title)}>{t('privacy.title')}</h1>
          <p {...stylex.props(styles.updated)}>{t('privacy.updated', { date: updated })}</p>
        </div>

        {PRIVACY_SECTIONS.map(({ id, paragraphs, items, closing = 0 }) => {
          const paragraph = (n: number) => (
            <p key={n} {...stylex.props(styles.paragraph)}>
              {t(`privacy.${id}.p${n}`)}
            </p>
          );
          const numbers = range(paragraphs);
          return (
            <section key={id} aria-labelledby={`privacy-${id}`} {...stylex.props(styles.section)}>
              <h2 id={`privacy-${id}`} {...stylex.props(styles.sectionTitle)}>
                {t(`privacy.${id}.title`)}
              </h2>
              {numbers.slice(0, paragraphs - closing).map(paragraph)}
              {items > 0 && (
                <ul {...stylex.props(styles.list)}>
                  {range(items).map((n) => (
                    <li key={n} {...stylex.props(styles.item)}>
                      {t(`privacy.${id}.i${n}`)}
                    </li>
                  ))}
                </ul>
              )}
              {numbers.slice(paragraphs - closing).map(paragraph)}
              {id === 'contact' && (
                <TextAnchor href={`mailto:${PRIVACY_CONTACT_EMAIL}`} xstyle={styles.email}>
                  {PRIVACY_CONTACT_EMAIL}
                </TextAnchor>
              )}
            </section>
          );
        })}
      </main>
    </div>
  );
}
