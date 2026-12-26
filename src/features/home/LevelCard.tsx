import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card/Card';
import { controlStyles } from '../../components/ui/control.styles';
import { Divider } from '../../components/ui/Divider/Divider';
import { Icon } from '../../components/ui/Icon/Icon';
import { ProgressMeter } from '../../components/ui/ProgressMeter/ProgressMeter';
import { formatDisplayLevel } from '../player/rating-config';
import type { HomeLevelTrend } from './home-contracts';
import { levelCardStyles as s } from './level-card.styles';

/** The caller's place in one community. `position` null is a known "not ranked". */
export type LevelCardRank = {
  communityId: string;
  communityName: string;
  position: number | null;
  total: number | null;
};

/** The shortest bar, so the lowest level in range stays visible. */
const MIN_BAR_PERCENT = 30;

function Chart({ points }: { points: HomeLevelTrend['points'] }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const levels = points.map((point) => point.display_level);
  const low = Math.min(...levels);
  const range = Math.max(...levels) - low;
  return (
    <>
      <span aria-hidden="true" data-level-chart="" {...stylex.props(s.chart)}>
        {levels.map((level, index) => (
          <span
            // Bars are positions in the series.
            key={index}
            {...stylex.props(
              s.bar,
              index === levels.length - 1 && s.newest,
              s.barHeight(
                range === 0
                  ? 100
                  : MIN_BAR_PERCENT + ((level - low) / range) * (100 - MIN_BAR_PERCENT)
              )
            )}
          />
        ))}
      </span>
      <span {...stylex.props(s.srOnly)}>
        {t('home.level.chart', {
          count: levels.length,
          from: formatDisplayLevel(levels[0]!, locale),
          to: formatDisplayLevel(levels.at(-1)!, locale)
        })}
      </span>
    </>
  );
}

function Change({ delta }: { delta: number }) {
  const { t, i18n } = useTranslation();
  const hundredths = Math.round(delta * 100);
  if (hundredths === 0) return <p {...stylex.props(s.change)}>{t('home.level.noChange')}</p>;
  const up = hundredths > 0;
  return (
    <p {...stylex.props(s.change, up ? s.up : s.down)}>
      <span aria-hidden="true" {...stylex.props(s.changeIcon)}>
        <Icon name={up ? 'trending-up' : 'trending-down'} />
      </span>
      {t('home.level.change', {
        delta: new Intl.NumberFormat(i18n.resolvedLanguage ?? i18n.language, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
          signDisplay: 'exceptZero'
        }).format(delta)
      })}
    </p>
  );
}

function RankRow({ rank }: { rank: LevelCardRank }) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.resolvedLanguage ?? i18n.language);
  const label = t('home.level.ranking', { community: rank.communityName });
  const spoken =
    rank.position === null
      ? t('home.level.notRanked')
      : rank.total === null
        ? t('home.ranking.skillRankedNoTotal', { position: number.format(rank.position) })
        : t('home.ranking.skillRanked', {
            position: number.format(rank.position),
            total: number.format(rank.total)
          });
  return (
    <Link
      to="/community/$communityId/ranking"
      params={{ communityId: rank.communityId }}
      aria-label={`${label}: ${spoken}`}
      {...stylex.props(s.rank, controlStyles.focusRing)}
    >
      <span {...stylex.props(s.rankLabel)}>{label}</span>
      <span {...stylex.props(s.rankValue)}>
        {rank.position === null ? (
          <span {...stylex.props(s.rankPosition)}>{t('home.level.notRanked')}</span>
        ) : (
          <>
            <span {...stylex.props(s.rankPosition)}>#{number.format(rank.position)}</span>
            {rank.total !== null && (
              <span {...stylex.props(s.rankTotal)}>
                {t('home.levelSummary.rankOf', { total: number.format(rank.total) })}
              </span>
            )}
          </>
        )}
        <span aria-hidden="true" {...stylex.props(s.chevron)}>
          <Icon name="chevron-right" />
        </span>
      </span>
    </Link>
  );
}

/** Frame zIw09. */
export function LevelCard({
  level,
  trend,
  rank
}: {
  level: { display_level: number; reliability_percent: number };
  /** Null when the rating history is unknown: no change and no chart. */
  trend: HomeLevelTrend | null;
  /** Null when the ranking is unknown: the row is left out. */
  rank: LevelCardRank | null;
}) {
  const { t, i18n } = useTranslation();
  const delta = trend?.last_delta;
  return (
    <Card xstyle={s.card}>
      <div {...stylex.props(s.top)}>
        <div {...stylex.props(s.value)}>
          <strong {...stylex.props(s.number)}>
            {formatDisplayLevel(level.display_level, i18n.resolvedLanguage ?? i18n.language)}
          </strong>
          {delta !== null && delta !== undefined && <Change delta={delta} />}
        </div>
        {trend && trend.points.length > 1 && <Chart points={trend.points} />}
      </div>
      <ProgressMeter
        label={t('profile.reliability')}
        value={level.reliability_percent}
        valueText={t('profile.percent', { value: level.reliability_percent })}
      />
      {rank && (
        <>
          <Divider />
          <RankRow rank={rank} />
        </>
      )}
    </Card>
  );
}
