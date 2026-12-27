import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card/Card';
import { Divider } from '../../components/ui/Divider/Divider';
import { LevelChange } from '../../components/ui/LevelChange/LevelChange';
import { Scoreboard, type ScoreboardSide } from '../../components/ui/Scoreboard/Scoreboard';
import { StatusBadge, type StatusBadgeTone } from '../../components/ui/StatusBadge/StatusBadge';
import type { IconName } from '../../components/ui/Icon/Icon';
import { dateTimeLabel } from '../home/home-format';
import { detailStyles as d } from './notification-detail.styles';
import { levelSummary } from './notification-level';
import type { ResultNotificationContext, ResultNotificationPlayer } from './notification-target';

type Pill = { key: string; tone: StatusBadgeTone; icon?: IconName };

const sideOf = (team: 'team_a' | 'team_b'): ScoreboardSide => (team === 'team_a' ? 'a' : 'b');

/** The state of the linked version; an outcome only once that version is confirmed. */
function resultPill({ proposal_status, classification, caller_side }: ResultNotificationContext) {
  if (proposal_status === 'superseded') return { key: 'superseded', tone: 'muted' } satisfies Pill;
  if (proposal_status === 'pending') return { key: 'waiting', tone: 'warning' } satisfies Pill;
  if (proposal_status === 'disputed') return { key: 'disputed', tone: 'warning' } satisfies Pill;
  if (classification === 'draw' || classification === 'incomplete')
    return { key: classification, tone: 'neutral' } satisfies Pill;
  if (classification === null) return null;
  // No pair is "A" or "B" on screen: the lit names show who won.
  if (!caller_side) return { key: 'confirmed', tone: 'neutral' } satisfies Pill;
  return caller_side === classification
    ? ({ key: 'won', tone: 'highlight', icon: 'trophy' } satisfies Pill)
    : ({ key: 'lost', tone: 'neutral' } satisfies Pill);
}

/**
 * Blocks under the heading of a result notice, from the linked version only (frame dkFFb): the
 * scoreboard, then the caller's level change. Without teams and sets the facts stay as text.
 */
export function NotificationResultOutcome({
  context,
  timeZone
}: {
  context: ResultNotificationContext;
  timeZone?: string | null | undefined;
}) {
  const { t, i18n } = useTranslation();
  if (context.entry_ready) return null;
  const pill = resultPill(context);
  const showZone = Boolean(timeZone) && context.timezone !== timeZone;
  const when = dateTimeLabel(context.starts_at, i18n.language, context.timezone, showZone);
  const group = t('notifications.result.group', { number: context.group_number });
  const { sets, team_a: teamA, team_b: teamB } = context;
  const players = (team: ResultNotificationPlayer[]) =>
    team.map((player) => ({
      label: player.is_self
        ? t('notifications.result.you')
        : (player.display_name ?? t('player.formerPlayer')),
      name: player.display_name,
      isViewer: player.is_self
    }));
  const before = context.level_before ?? null;
  const after = context.level_after ?? null;

  return (
    <>
      {sets && teamA && teamB && pill ? (
        <Scoreboard
          title={when}
          place={`${context.venue} · ${group}`}
          pill={{
            label: t(`notifications.result.pill.${pill.key}`),
            tone: pill.tone,
            ...('icon' in pill && { icon: pill.icon })
          }}
          teams={{ a: players(teamA), b: players(teamB) }}
          viewerSide={context.caller_side ? sideOf(context.caller_side) : null}
          sets={sets.map((set) => ({
            a: set.team_a_games,
            b: set.team_b_games,
            unfinished: !set.completed
          }))}
          winner={
            context.classification === 'team_a' || context.classification === 'team_b'
              ? sideOf(context.classification)
              : null
          }
          confirmed={context.proposal_status === 'confirmed'}
          labels={{
            table: t('notifications.result.scoreboard.table'),
            pairs: t('notifications.result.scoreboard.pairs'),
            set: (number) => t('notifications.result.scoreboard.set', { number }),
            notPlayed: t('notifications.result.scoreboard.notPlayed'),
            notFinished: t('notifications.result.scoreboard.notFinished')
          }}
        />
      ) : (
        <Card xstyle={d.card}>
          <div {...stylex.props(d.cardHeader)}>
            <h2 {...stylex.props(d.cardTitle)}>{t('notifications.result.cardTitle')}</h2>
            {pill && (
              <StatusBadge tone={pill.tone}>
                {t(`notifications.result.pill.${pill.key}`)}
              </StatusBadge>
            )}
          </div>
          <p {...stylex.props(d.note)}>{`${context.venue} · ${when}`}</p>
          <Divider />
          <p {...stylex.props(d.note)}>
            {group} · {t('matches.results.versionLabel', { version: context.proposal_version })}
          </p>
          {context.score && (
            <p {...stylex.props(d.value)}>
              {t('notifications.result.score', { score: context.score })}
            </p>
          )}
        </Card>
      )}
      {context.proposal_status === 'pending' && context.review_deadline_at && (
        <p {...stylex.props(d.note)}>
          {t('notifications.result.deadline', {
            deadline: new Intl.DateTimeFormat(i18n.language, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
              ...(showZone && { timeZoneName: 'short' }),
              timeZone: context.timezone
            }).format(new Date(context.review_deadline_at))
          })}
        </p>
      )}
      {!context.is_current && (
        <p {...stylex.props(d.note)}>
          {t('notifications.result.historicalVersion', { version: context.proposal_version })}
        </p>
      )}
      {before !== null && after !== null ? (
        <LevelChange
          label={t('notifications.level.label')}
          before={before}
          after={after}
          locale={i18n.language}
          noChangeLabel={t('notifications.level.noChange')}
          summary={levelSummary(t, i18n.language, before, after)}
        />
      ) : (
        context.rating_pending && <p {...stylex.props(d.note)}>{t('notifications.level.soon')}</p>
      )}
    </>
  );
}
