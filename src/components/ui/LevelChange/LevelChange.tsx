import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { accessibilityStyles } from '../../accessibility.styles';
import { Card } from '../Card/Card';
import { Icon } from '../Icon/Icon';
import { StatusBadge } from '../StatusBadge/StatusBadge';
import { styles } from './level-change.styles';
import { levelRuler } from './level-ruler';

type LevelChangeProps = {
  label: string;
  before: number;
  after: number;
  /** Formats the levels, the signed change and the ruler's ends. */
  locale: string;
  noChangeLabel: string;
  /** The one sentence assistive technology gets for the whole card. */
  summary: string;
  xstyle?: StyleXStyles;
};

/** Frame kRqAz. Sign and icon carry the direction, never colour alone. */
export function LevelChange({
  label,
  before,
  after,
  locale,
  noChangeLabel,
  summary,
  xstyle
}: LevelChangeProps) {
  const format = (value: number, options?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      ...options
    })
      .format(value)
      // The minus sign, not the hyphen the formatter writes.
      .replace('-', '\u2212');
  const bound = (value: number) => format(value, { minimumFractionDigits: 1 });
  // What is shown decides the direction, so equal-looking levels never read as a change.
  const change = (Math.round(after * 100) - Math.round(before * 100)) / 100;
  const ruler = levelRuler(before, after);
  return (
    <Card {...(xstyle && { xstyle })}>
      <p {...stylex.props(accessibilityStyles.visuallyHidden)}>{summary}</p>
      <div aria-hidden="true" {...stylex.props(styles.summary)}>
        <div {...stylex.props(styles.levels)}>
          <span {...stylex.props(styles.label)}>{label}</span>
          <span {...stylex.props(styles.values)}>
            <span {...stylex.props(styles.previous)}>{format(before)}</span>
            <span {...stylex.props(styles.arrow)}>
              <Icon name="arrow-right" />
            </span>
            <span {...stylex.props(styles.updated)}>{format(after)}</span>
          </span>
        </div>
        {change === 0 ? (
          <StatusBadge tone="neutral">{noChangeLabel}</StatusBadge>
        ) : (
          <StatusBadge
            tone={change > 0 ? 'positive' : 'neutral'}
            icon={change > 0 ? 'trending-up' : 'trending-down'}
          >
            {format(change, { signDisplay: 'always' })}
          </StatusBadge>
        )}
      </div>
      <div aria-hidden="true" {...stylex.props(styles.ruler)}>
        <span {...stylex.props(styles.track)} />
        {change !== 0 && (
          <>
            <span
              {...stylex.props(
                styles.bar(Math.min(ruler.from, ruler.to), Math.abs(ruler.to - ruler.from))
              )}
            />
            <span
              data-marker="previous"
              {...stylex.props(styles.at(ruler.from), styles.previousMarker)}
            />
          </>
        )}
        <span data-marker="updated" {...stylex.props(styles.at(ruler.to), styles.updatedMarker)} />
      </div>
      <div aria-hidden="true" {...stylex.props(styles.bounds)}>
        <span>{bound(ruler.start)}</span>
        <span>{bound(ruler.end)}</span>
      </div>
    </Card>
  );
}
