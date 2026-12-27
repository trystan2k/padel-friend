import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card/Card';
import { Divider } from '../../components/ui/Divider/Divider';
import { LevelChange } from '../../components/ui/LevelChange/LevelChange';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { formatRequestedRange } from '../level-reviews/level-review-format';
import { formatLevel, formatRatingDate } from '../player/rating-format';
import { NotificationDetailRow } from './NotificationDetailChrome';
import { detailStyles as d } from './notification-detail.styles';
import { levelSummary } from './notification-level';
import type { LevelReviewNotificationContext } from './notification-target';

/**
 * Blocks under the heading of a level review decision. Approved (frame d0Qcrm): the level change,
 * the admin's note and what changes. Denied keeps its outcome card.
 */
export function NotificationLevelReviewOutcome({
  context
}: {
  context: LevelReviewNotificationContext;
}) {
  const { t, i18n } = useTranslation();
  const note = context.decision_note.trim();
  const date = formatRatingDate(context.decided_at, i18n.language);

  if (context.outcome === 'rejected' || context.approved_level === null)
    return (
      <Card xstyle={d.card}>
        <div {...stylex.props(d.cardHeader)}>
          <h2 {...stylex.props(d.cardTitle)}>{t('notifications.levelReview.cardTitle')}</h2>
          <StatusBadge tone="danger" icon="x">
            {t('levelReview.status.rejected')}
          </StatusBadge>
        </div>
        <Divider />
        <NotificationDetailRow
          label={t('notifications.levelReview.requestedLabel')}
          value={formatRequestedRange(context, i18n.language, t)}
        />
        <NotificationDetailRow label={t('notifications.levelReview.decidedLabel')} value={date} />
        {note && <p {...stylex.props(d.note)}>{t('notifications.levelReview.note', { note })}</p>}
      </Card>
    );

  const level = formatLevel(context.approved_level, i18n.language);
  const previous = context.previous_level ?? null;
  return (
    <>
      {previous === null ? (
        <Card>
          <p {...stylex.props(d.levelLine)}>
            <span {...stylex.props(d.label)}>{t('notifications.level.label')}</span>
            <span {...stylex.props(d.levelValue)}>{level}</span>
          </p>
        </Card>
      ) : (
        <LevelChange
          label={t('notifications.level.label')}
          before={previous}
          after={context.approved_level}
          locale={i18n.language}
          noChangeLabel={t('notifications.level.noChange')}
          summary={levelSummary(t, i18n.language, previous, context.approved_level)}
        />
      )}
      <Card xstyle={d.noteCard}>
        <p {...stylex.props(d.noteLabel)}>
          {t(note ? 'notifications.levelReview.noteLabel' : 'notifications.levelReview.decidedOn', {
            date
          })}
        </p>
        {note && <p {...stylex.props(d.body)}>{note}</p>}
      </Card>
      <div {...stylex.props(d.section)}>
        <SectionHeader level={2} title={t('notifications.levelReview.changesTitle')} />
        <ListCard>
          <ListRow
            key="next"
            isStatic
            icon="calendar-check"
            title={t('notifications.levelReview.nextTitle', { level })}
            meta={t('notifications.levelReview.nextMeta')}
          />
          <ListRow
            key="past"
            isStatic
            icon="history"
            title={t('notifications.levelReview.pastTitle')}
            meta={t('notifications.levelReview.pastMeta')}
          />
        </ListCard>
      </div>
    </>
  );
}
