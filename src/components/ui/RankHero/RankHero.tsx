import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { accessibilityStyles } from '../../accessibility.styles';
import { Avatar } from '../Avatar/Avatar';
import { HeroCard } from '../HeroCard/HeroCard';
import { gapPositions, stopCenters } from './gap-positions';
import { styles } from './rank-hero.styles';

export type RankStop = {
  /** Shown under the avatar; "You" for the viewer. */
  name: string;
  /** For the initials. */
  avatarName: string | null;
  /** Only places the stop on the line; `valueText` is what is shown. */
  value: number;
  valueText: string;
};

type RankGap = {
  self: RankStop;
  /** The next player below the viewer. */
  behind?: RankStop;
  /** The next player above; without one the viewer is first. */
  ahead?: RankStop;
  /** "0.15 to catch Miguel". */
  label: string;
  /** Everything the line shows, as sentences: the line itself is hidden from assistive technology. */
  summary: string;
};

type RankHeroProps = {
  /** "#4". */
  figure: string;
  label: string;
  detail?: string;
  /** Left out, or without a neighbour, no line is drawn. */
  gap?: RankGap;
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
};

function GapLine({ self, behind, ahead, label, summary }: RankGap) {
  const stops = [behind, self, ahead].filter((stop) => stop !== undefined);
  if (stops.length < 2) return null;
  const centers = stopCenters(gapPositions(stops.map((stop) => stop.value)));
  // The lime stretch runs from the viewer to the next player: ahead, or behind for first place.
  const own = stops.indexOf(self);
  const start = ahead ? own : own - 1;
  // Both exist: there are two stops or more, and `start` is the lower of the two joined.
  const [from = '', to = ''] = centers.slice(start, start + 2);
  return (
    <>
      <p {...stylex.props(accessibilityStyles.visuallyHidden)}>{summary}</p>
      <div aria-hidden="true" {...stylex.props(styles.gap)}>
        <span {...stylex.props(styles.gapLabel(`(${from} + ${to}) / 2`))}>{label}</span>
        <div {...stylex.props(styles.track)}>
          <span {...stylex.props(styles.line)} />
          <span {...stylex.props(styles.stretch(from, to))} />
          {stops.map((stop, index) => (
            <span
              key={stop === self ? 'self' : stop === ahead ? 'ahead' : 'behind'}
              {...stylex.props(styles.stop(centers[index] ?? ''))}
            >
              <Avatar name={stop.avatarName} tone={stop === self ? 'self' : 'court'} />
              <span {...stylex.props(styles.stopText)}>
                <span {...stylex.props(styles.stopName)}>{stop.name}</span>
                <span {...stylex.props(styles.stopValue)}>{stop.valueText}</span>
              </span>
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

/** Frame LF907: the viewer's place, and the gap to the players around them. */
export function RankHero({ figure, label, detail, gap, xstyle }: RankHeroProps) {
  return (
    <HeroCard figure={figure} label={label} detail={detail} xstyle={xstyle}>
      {gap && <GapLine {...gap} />}
    </HeroCard>
  );
}
