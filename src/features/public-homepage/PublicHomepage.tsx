import * as stylex from '@stylexjs/stylex';
import { publicPageStyles } from '../../components/public-page.styles';
import { AppHeader } from '../../components/ui/AppHeader/AppHeader';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { PrivacyLink } from '../../components/ui/PrivacyLink/PrivacyLink';
import { Card } from '../../components/ui/Card/Card';
import { GlyphTile } from '../../components/ui/GlyphTile/GlyphTile';
import { TextAnchor } from '../../components/ui/TextLink/TextLink';
import { useTranslation } from 'react-i18next';
import { PRIVACY_CONTACT_EMAIL } from '../privacy/privacy-content';
import { styles } from './public-homepage.styles';

const features = [
  { key: 'findMatches', icon: 'search' },
  { key: 'inviteFriends', icon: 'user-plus' },
  { key: 'trackResults', icon: 'trophy' }
] as const;

export function PublicHomepage({ authenticated }: { authenticated: boolean }) {
  const { t } = useTranslation();

  return (
    <div data-public-homepage="" {...stylex.props(publicPageStyles.page)}>
      <AppHeader brand={t('publicHomepage.brand')} xstyle={publicPageStyles.column} />

      <main {...stylex.props(publicPageStyles.column, publicPageStyles.rails, styles.main)}>
        <div {...stylex.props(styles.hero)}>
          <h1 {...stylex.props(styles.title)}>{t('publicHomepage.hero.title')}</h1>
          <p {...stylex.props(styles.description)}>{t('publicHomepage.hero.description')}</p>
          <div {...stylex.props(styles.actions)}>
            {authenticated ? (
              <>
                <ButtonLink to="/dashboard" size="md">
                  {t('publicHomepage.actions.dashboard')}
                </ButtonLink>
                <p {...stylex.props(styles.signedInNote)}>
                  {t('publicHomepage.actions.signedInNote')}
                </p>
              </>
            ) : (
              <>
                <ButtonLink to="/login" size="md">
                  {t('publicHomepage.actions.signIn')}
                </ButtonLink>
                <ButtonLink to="/onboarding/account" variant="secondary" size="md">
                  {t('publicHomepage.actions.createAccount')}
                </ButtonLink>
              </>
            )}
          </div>
        </div>

        <section {...stylex.props(styles.features)}>
          <h2 {...stylex.props(styles.sectionTitle)}>{t('publicHomepage.features.heading')}</h2>
          <ul {...stylex.props(styles.featureList)}>
            {features.map(({ key, icon }) => (
              <li key={key}>
                <Card xstyle={styles.card}>
                  <GlyphTile size="lg" tone="green" icon={icon} xstyle={styles.featureGlyph} />
                  <div {...stylex.props(styles.cardCopy)}>
                    <h3 {...stylex.props(styles.cardTitle)}>
                      {t(`publicHomepage.features.${key}.title`)}
                    </h3>
                    <p {...stylex.props(styles.body)}>
                      {t(`publicHomepage.features.${key}.description`)}
                    </p>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer {...stylex.props(styles.footer)}>
        <div
          {...stylex.props(publicPageStyles.column, publicPageStyles.rails, styles.footerContent)}
        >
          <div {...stylex.props(styles.footerLinks)}>
            <PrivacyLink canonical />
            <div {...stylex.props(styles.contact)}>
              <p {...stylex.props(styles.contactLabel)}>{t('publicHomepage.footer.contact')}</p>
              <TextAnchor href={`mailto:${PRIVACY_CONTACT_EMAIL}`} xstyle={styles.contactLink}>
                {t('publicHomepage.footer.contactEmail', { email: PRIVACY_CONTACT_EMAIL })}
              </TextAnchor>
            </div>
          </div>
          <div {...stylex.props(styles.operator)}>
            <p {...stylex.props(styles.body)}>{t('publicHomepage.footer.operator')}</p>
            <p {...stylex.props(styles.body)}>{t('publicHomepage.footer.audience')}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
