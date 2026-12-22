import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { me as s } from '../player/me.styles';

/**
 * Platform Admin entry on the Me destination (D5). `allowed` is the server-reported access
 * context (`get_level_review_access`), never a client role guess; the routes re-check it.
 */
export function PlatformAdminEntry({ allowed }: { allowed: boolean }) {
  const { t } = useTranslation();
  if (!allowed) return null;
  return (
    <section aria-labelledby="platform-admin-entry" {...stylex.props(s.stack)}>
      <h2 id="platform-admin-entry" {...stylex.props(s.sectionTitle)}>
        {t('levelReview.admin.entryTitle')}
      </h2>
      <ul {...stylex.props(s.list)}>
        <li {...stylex.props(s.listItem)}>
          <ListRow
            title={t('levelReview.admin.entryLink')}
            meta={t('levelReview.admin.entryDescription')}
            render={<Link to="/platform-admin/level-reviews" />}
          />
        </li>
        <li {...stylex.props(s.listItem)}>
          <ListRow
            title={t('matches.corrections.diagnostics.entryLink')}
            render={<Link to="/platform-admin/result-repairs" />}
          />
        </li>
      </ul>
    </section>
  );
}
