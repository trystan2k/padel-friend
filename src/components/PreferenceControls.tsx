import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import type { Locale } from '../i18n/config';
import type { AppTheme } from '../features/preferences/app-preferences';
import { rootStyles } from '../root.styles';
import { Icon } from './ui/Icon/Icon';

type PreferenceControlsProps = {
  locale: Locale;
  theme: AppTheme;
  /** Icon chips of the public header; without it, the small text pills of the other pages. */
  publicChrome: boolean;
  onLocaleChange: (next: string) => void;
  onThemeChange: (next: AppTheme) => void;
};

function PublicControlIcon({ icon }: { icon: 'globe' | 'moon' | 'sun' }) {
  return (
    <span {...stylex.props(rootStyles.homeIcon)}>
      <Icon name={icon} />
    </span>
  );
}

/** The floating language and theme controls. */
export function PreferenceControls({
  locale,
  theme,
  publicChrome,
  onLocaleChange,
  onThemeChange
}: PreferenceControlsProps) {
  const { t } = useTranslation();
  const chip = stylex.props(
    rootStyles.chip,
    rootStyles.focusChip,
    publicChrome && rootStyles.homeChip
  );
  return (
    <div {...stylex.props(rootStyles.controls, publicChrome && rootStyles.homeControls)}>
      <label {...chip}>
        <span aria-hidden="true" {...stylex.props(rootStyles.chipText, rootStyles.localeText)}>
          {publicChrome ? <PublicControlIcon icon="globe" /> : locale.slice(0, 2)}
        </span>
        <select
          id="locale"
          aria-label={t('language')}
          {...stylex.props(rootStyles.locale)}
          value={locale}
          onChange={(event) => onLocaleChange(event.target.value)}
        >
          <option value="en">{t('languageNames.en')}</option>
          <option value="pt-BR">{t('languageNames.pt-BR')}</option>
          <option value="es">{t('languageNames.es')}</option>
        </select>
      </label>
      <label {...chip}>
        <span aria-hidden="true" {...stylex.props(rootStyles.chipText)}>
          {publicChrome ? <PublicControlIcon icon={theme === 'dark' ? 'sun' : 'moon'} /> : t(theme)}
        </span>
        <select
          id="theme"
          aria-label={t('theme')}
          {...stylex.props(rootStyles.locale)}
          value={theme}
          onChange={(event) => onThemeChange(event.target.value === 'dark' ? 'dark' : 'light')}
        >
          <option value="light">{t('light')}</option>
          <option value="dark">{t('dark')}</option>
        </select>
      </label>
    </div>
  );
}
