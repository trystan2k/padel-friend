import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { centerStyles as styles } from './notification-center.styles';

/** Placeholder rows for a first page; the status text is what assistive technology gets. */
export function NotificationsSkeleton() {
  const { t } = useTranslation();
  return (
    <>
      <output {...stylex.props(accessibilityStyles.visuallyHidden)}>
        {t('notifications.loading')}
      </output>
      <div aria-hidden="true">
        <ListCard>
          {['first', 'second', 'third'].map((key) => (
            <div key={key} {...stylex.props(styles.skeletonRow)}>
              <span {...stylex.props(styles.skeletonTile)} />
              <span {...stylex.props(styles.skeletonText)}>
                <span {...stylex.props(styles.skeletonLine)} />
                <span {...stylex.props(styles.skeletonLine, styles.skeletonShort)} />
              </span>
            </div>
          ))}
        </ListCard>
      </div>
    </>
  );
}
